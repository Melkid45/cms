import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { handleUpdate, type TgUpdate } from "./approvals/service";
import { readApprovals } from "./approvals/store";
import { conversationOf, teamReply, waitingConversations } from "./chat";
import { MAX_TEXT } from "./chat-shared";
import { connectSharedChat, dropSharedChat, sharedToken, telegramCall } from "./crm/telegram";
import { withDoc } from "./doc-store";
import { joinBuyerChat, leaveBuyerChat } from "./order-flow";
import { BUYER_BOT, flowLocale } from "./order-flow-shared";
import { StoreError } from "./server";
import { readRegistry } from "./sites";

// One Telegram bot for every website (Vova, 2026-12-24): the client presses "Connect Telegram" and
// Start, nothing else. The button makes a one-time code that belongs to their website; the chat that
// sends the code gets the messages of that website only. A website may still use its own bot.
// Telegram calls one address of ours for this bot; the chat decides which websites an answer is for.
interface SharedDoc {
  // sha256 of the code → website; used once, short-lived.
  codes: Record<string, { siteId: string; until: number }>;
  // chat id → websites connected to it (an owner of two shops has both in one chat).
  chats: Record<string, string[]>;
  bot?: { key: string; name: string; webhook?: string };
  handled: number[];
  // Buyers who follow an order: their chat → orders. A buyer's chat gets nothing else of the website.
  buyers?: Record<string, { siteId: string; id: string; locale: string; shop: string }[]>;
}
const empty = (): SharedDoc => ({ codes: {}, chats: {}, handled: [] });
const store = <T>(fn: (d: SharedDoc) => T, write = true) => withDoc<SharedDoc, T>("telegram-shared", empty, fn, write);
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const CODE_MINUTES = 30;

function secrets() {
  const secret = process.env.CMS_AUTH_SECRET;
  if (!secret && process.env.NODE_ENV !== "development") throw new StoreError("Configure CMS_AUTH_SECRET first.", 503);
  const mac = (purpose: string) => createHmac("sha256", secret || "local-development-only").update(`telegram-shared:${purpose}`).digest("hex");
  return { path: mac("path").slice(0, 32), header: mac("header").slice(0, 48) };
}
export function checkSharedWebhook(path: string, header: string | null) {
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const expected = secrets();
  return same(path, expected.path) && !!header && same(header, expected.header);
}

// The bot's name, and our address told to Telegram: once per bot and address.
async function prepare(base: string) {
  const token = sharedToken();
  if (!token) throw new StoreError("The Telegram bot is not ready yet.", 503);
  if (!/^https:\/\//.test(base) && !process.env.TELEGRAM_API_URL) throw new StoreError("Telegram needs a public https address.", 503);
  const { path, header } = secrets();
  const key = hash(token).slice(0, 16), webhook = `${base.replace(/\/$/, "")}/api/telegram/shared/${path}`;
  const saved = await store((d) => d.bot, false);
  if (saved?.key === key && saved.webhook === webhook) return saved.name;
  const me = (await telegramCall(token, "getMe", {})) as { username?: string };
  if (!me.username) throw new StoreError("The Telegram bot is not ready yet.", 503);
  await telegramCall(token, "setWebhook", { url: webhook, secret_token: header, allowed_updates: ["message", "callback_query"] });
  await store((d) => void (d.bot = { key, name: me.username!, webhook }));
  return me.username;
}

export async function connectLinks(siteId: string, base: string) {
  const name = await prepare(base);
  const code = randomBytes(24).toString("base64url");
  await store((d) => {
    const now = Date.now();
    // A new link replaces the earlier ones of the website.
    d.codes = Object.fromEntries(Object.entries(d.codes).filter(([, c]) => c.until > now && c.siteId !== siteId));
    d.codes[hash(code)] = { siteId, until: now + CODE_MINUTES * 60_000 };
  });
  return { chat: `https://t.me/${name}?start=${code}`, group: `https://t.me/${name}?startgroup=${code}`, minutes: CODE_MINUTES };
}

// Button for a buyer: Start with it connects this chat to this one order.
const BUYER = /^o-([a-z0-9]{1,30})-([\w-]{22})$/;
export async function buyerLink(siteId: string, key: string | undefined, base: string) {
  const start = `o-${siteId}-${key}`;
  return sharedToken() && BUYER.test(start) ? `https://t.me/${await prepare(base)}?start=${start}` : "";
}
export const buyerBotReady = (base: string) => (sharedToken() ? prepare(base).then(() => true, () => false) : Promise.resolve(false));

const release = (d: SharedDoc, siteId: string) => {
  for (const [chat, sites] of Object.entries(d.chats)) {
    d.chats[chat] = sites.filter((s) => s !== siteId);
    if (!d.chats[chat].length) delete d.chats[chat];
  }
};
// The website was disconnected in the CMS or got its own bot.
export const releaseSite = (siteId: string) =>
  store((d) => {
    release(d, siteId);
    for (const [key, c] of Object.entries(d.codes)) if (c.siteId === siteId) delete d.codes[key];
  });

interface Message {
  message_id: number;
  chat: { id: number; type?: string; title?: string; first_name?: string; last_name?: string; username?: string };
  from?: { is_bot?: boolean };
  text?: string;
  voice?: unknown;
  audio?: unknown;
  reply_to_message?: { message_id: number };
  migrate_to_chat_id?: number;
}
const chatTitle = (c: Message["chat"]) => (c.title || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.username || "Telegram").slice(0, 80);
const siteName = async (id: string) => (await readRegistry()).sites.find((s) => s.id === id)?.name;

// One update of the shared bot. Returns what happened (for tests; no secrets).
export async function handleShared(update: TgUpdate): Promise<string> {
  const token = sharedToken();
  if (!token) return "no bot";
  const fresh = await store((d) => {
    if (d.handled.includes(update.update_id)) return false;
    d.handled = [...d.handled, update.update_id].slice(-500);
    return true;
  });
  if (!fresh) return "duplicate";
  const say = (chatId: string, text: string) => telegramCall(token, "sendMessage", { chat_id: chatId, text, disable_web_page_preview: true }).catch(() => null);

  const cb = update.callback_query;
  if (cb) {
    const chatId = String(cb.message?.chat.id ?? ""), itemId = cb.data?.split(":").at(-1);
    for (const siteId of await sitesOf(chatId))
      if ((await readApprovals(siteId)).items.some((i) => i.id === itemId)) return handleUpdate(siteId, update);
    await telegramCall(token, "answerCallbackQuery", { callback_query_id: cb.id, text: "This is no longer available." }).catch(() => {});
    return "ignored: no website for this button";
  }

  const message = update.message as Message | undefined;
  if (!message || message.from?.is_bot) return "ignored";
  const chatId = String(message.chat.id), text = message.text?.trim() ?? "";

  // A group that became a supergroup gets a new id.
  if (message.migrate_to_chat_id) {
    const next = String(message.migrate_to_chat_id);
    for (const siteId of await sitesOf(chatId)) await join(siteId, next, chatTitle(message.chat));
    return "moved";
  }

  const start = /^\/start(?:@\w+)?(?:\s+([\w-]{10,64}))?$/.exec(text);
  const buyer = start?.[1] && message.chat.type === "private" ? BUYER.exec(start[1]) : null;
  if (buyer) {
    const site = (await readRegistry()).sites.find((s) => s.id === buyer[1]);
    const order = site && (await joinBuyerChat(site, buyer[2], chatId));
    if (order) {
      await store((d) => {
        const others = (d.buyers?.[chatId] ?? []).filter((b) => b.id !== order.id);
        d.buyers = { ...d.buyers, [chatId]: [...others, { siteId: site.id, id: order.id, locale: order.locale, shop: order.shop }].slice(-20) };
      });
      await say(chatId, BUYER_BOT[flowLocale(order.locale)].hello.replace("{n}", String(order.number)).replace("{shop}", () => order.shop));
      return "buyer connected";
    }
  }
  const follows = await store((d) => d.buyers?.[chatId] ?? [], false);
  if (follows.length && /^\/stop(?:@\w+)?$/.test(text)) {
    await store((d) => void delete d.buyers?.[chatId]);
    for (const b of follows) await leaveBuyerChat(b.siteId, b.id, chatId);
    await say(chatId, BUYER_BOT[flowLocale(follows.at(-1)!.locale)].stopped);
    if (!(await sitesOf(chatId)).length) return "buyer stopped";
  }
  if (start?.[1]) {
    const siteId = await store((d) => {
      const key = hash(start[1]), code = d.codes[key];
      delete d.codes[key];
      return code && code.until > Date.now() ? code.siteId : undefined;
    });
    const name = siteId && (await siteName(siteId));
    if (!siteId || !name) {
      await say(chatId, "This link was already used or is too old. Press “Connect Telegram” in your website settings again.");
      return "code refused";
    }
    const before = await join(siteId, chatId, chatTitle(message.chat));
    if (before && before !== chatId) await say(before, `${name}: messages now go to another chat.`);
    await say(chatId, `✅ Connected: ${name}\n\nNew enquiries, orders and chat messages of this website will come here. To answer a customer, use “Reply” on their message.\n\nTo stop, send /stop`);
    return "connected";
  }
  const sites = await sitesOf(chatId);
  if (!sites.length && follows.length) {
    const last = follows.at(-1)!;
    await say(chatId, BUYER_BOT[flowLocale(last.locale)].reply.replace("{shop}", () => last.shop));
    return "buyer told";
  }
  if (!sites.length) {
    // In a group the bot stays silent; a person who found it by name gets a hint.
    if (message.chat.type === "private" || start) await say(chatId, "Hi! To get messages from your website here, press “Connect Telegram” in your website settings.");
    return "ignored: chat not connected";
  }
  if (/^\/stop(?:@\w+)?$/.test(text)) {
    const names: string[] = [];
    for (const siteId of sites) {
      await dropSharedChat(siteId, chatId);
      names.push((await siteName(siteId)) ?? "");
    }
    await store((d) => void delete d.chats[chatId]);
    await say(chatId, `Stopped: ${names.filter(Boolean).join(", ")}. You can connect again in your website settings.`);
    return "stopped";
  }
  if (start) {
    await say(chatId, `Connected: ${(await Promise.all(sites.map(siteName))).filter(Boolean).join(", ")}`);
    return "already connected";
  }

  // "Reply" on a customer's message: the message belongs to one conversation of one website.
  const replyTo = message.reply_to_message?.message_id;
  if (replyTo && text)
    for (const siteId of sites) {
      const id = await conversationOf(siteId, replyTo);
      if (!id) continue;
      await teamReply(siteId, id, text.slice(0, MAX_TEXT), "telegram");
      return "answered";
    }
  // "Edit" was pressed under a prepared post: this text or voice message says what to change.
  for (const siteId of sites) {
    const waiting = (await readApprovals(siteId)).telegram.awaiting;
    if (waiting?.chatId === chatId && Date.parse(waiting.until) > Date.now()) return handleUpdate(siteId, update);
  }
  if (!text || text.startsWith("/")) return "ignored";
  // Without "Reply" the answer is clear only when one customer is waiting on all websites of the chat.
  const waiting = (await Promise.all(sites.map(async (siteId) => (await waitingConversations(siteId)).map((id) => ({ siteId, id }))))).flat();
  if (waiting.length === 1 && !replyTo) {
    await teamReply(waiting[0].siteId, waiting[0].id, text.slice(0, MAX_TEXT), "telegram");
    return "answered";
  }
  if (message.chat.type === "private" || replyTo) await say(chatId, "This was not sent. Use “Reply” on the customer's message, so we know who the answer is for.");
  return "ignored: unclear who it is for";
}
const sitesOf = (chatId: string) => store((d) => [...(d.chats[chatId] ?? [])], false);
// One chat per website; returns the chat that had it before.
async function join(siteId: string, chatId: string, title: string) {
  const before = await connectSharedChat(siteId, chatId, title);
  await store((d) => {
    release(d, siteId);
    d.chats[chatId] = [...(d.chats[chatId] ?? []), siteId];
  });
  return before;
}
