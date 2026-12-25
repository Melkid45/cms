import "server-only";
import { createHash, randomInt } from "node:crypto";
import { withDoc } from "./doc-store";
import { FLOW_TEXT, flowLocale, waNumber, type FlowLocale } from "./order-flow-shared";
import { StoreError } from "./server";
import type { ShopOrder } from "./shop";
import { GRAPH, seal, unseal } from "./social/accounts";
import type { Project } from "./types";

// WhatsApp of one shop (BUILDER.md → Order flow): the shop's own number in its own Meta account, so
// messages come from the shop and Meta bills the shop. Stored in `whatsapp:{siteId}`; the token is
// encrypted (same helper as the social tokens) and never returned, logged or put into an error.
// Meta lets a shop write first only with an approved text, so every step and language is a template.
interface WhatsAppDoc {
  phoneId?: string;
  businessId?: string;
  token?: string; // sealed
  number?: string;
  name?: string;
  // The set of texts Meta has approved (`setId`); another website address or name needs a new set.
  ready?: string;
  checkedAt?: number;
  lastError?: string;
}
const store = <T>(siteId: string, fn: (d: WhatsAppDoc) => T, write = true) => withDoc<WhatsAppDoc, T>(`whatsapp:${siteId}`, () => ({}), fn, write);
const read = (siteId: string) => store(siteId, (d) => ({ ...d }), false);
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 10);
const api = () => (process.env.NODE_ENV !== "production" && process.env.WHATSAPP_API_URL) || GRAPH;

async function call(token: string, path: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`${api()}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new StoreError("Meta did not answer. Try again later.", 502);
  }
  const data = (await response.json().catch(() => null)) as (Record<string, unknown> & { error?: { message?: string; error_data?: { details?: string } } }) | null;
  if (!response.ok || !data || data.error) {
    const said = data?.error?.error_data?.details || data?.error?.message || String(response.status);
    throw new StoreError(`Meta: ${said.replaceAll(token, "***").slice(0, 240)}`, 400);
  }
  return data;
}

// ---------------------------------------------------------------- the texts Meta approves
const STEPS = ["confirmed", "ready", "shipped", "done"] as const;
type Step = (typeof STEPS)[number];
const FROM: Record<FlowLocale, string> = {
  lv: "Šī ir automātiska ziņa no veikala {shop}.",
  ru: "Это автоматическое сообщение от магазина {shop}.",
  en: "This is an automatic message from {shop}.",
  de: "Dies ist eine automatische Nachricht von {shop}.",
};
// `link` = address of the order pages, empty when the shop does not use them.
export interface Shop {
  id: string;
  name: string;
  languages: string[];
  link: string;
}
export const shopOf = (siteId: string, project: Project, link: string): Shop => ({
  id: siteId,
  name: project.brand.name.replace(/[{}\r\n]/g, " ").trim().slice(0, 60),
  languages: project.languages?.enabled ?? [project.pages[0]?.locale ?? "en"],
  link,
});
function template(shop: Shop, step: Step, locale: FlowLocale) {
  const text = `${FLOW_TEXT[locale].say[step].replace("{n}", "{{1}}")}\n${FROM[locale].replace("{shop}", shop.name)}`;
  return {
    name: `order_${step}_${hash(`${text}|${shop.link}`)}`,
    language: locale,
    category: "UTILITY",
    components: [
      { type: "BODY", text, example: { body_text: [["1001"]] } },
      ...(shop.link
        ? [{ type: "BUTTONS", buttons: [{ type: "URL", text: FLOW_TEXT[locale].follow.slice(0, 25), url: `${shop.link}{{1}}`, example: [`${shop.link}1001-example`] }] }]
        : []),
    ],
  };
}
const templatesOf = (shop: Shop) => [...new Set(shop.languages.map(flowLocale))].flatMap((locale) => STEPS.map((step) => template(shop, step, locale)));
const setId = (shop: Shop) => hash(templatesOf(shop).map((t) => `${t.name}/${t.language}`).join());

// Sends missing texts to Meta and reads what is approved.
async function check(shop: Shop) {
  const saved = await read(shop.id);
  if (!saved.token) return { waiting: 0, refused: 0 };
  const token = unseal(saved.token);
  const wanted = templatesOf(shop);
  const states = new Map<string, string>();
  let after = "";
  for (let page = 0; page < 10; page++) {
    const list = (await call(token, `${saved.businessId}/message_templates?fields=name,language,status&limit=200${after && `&after=${encodeURIComponent(after)}`}`)) as {
      data?: { name: string; language: string; status: string }[];
      paging?: { next?: string; cursors?: { after?: string } };
    };
    for (const t of list.data ?? []) states.set(`${t.name}/${t.language}`, t.status);
    after = list.paging?.next ? (list.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }
  for (const t of wanted) {
    const key = `${t.name}/${t.language}`;
    if (!states.has(key)) states.set(key, String((await call(token, `${saved.businessId}/message_templates`, t)).status || "PENDING"));
  }
  const now = wanted.map((t) => states.get(`${t.name}/${t.language}`));
  const waiting = now.filter((s) => s !== "APPROVED").length;
  const refused = now.filter((s) => s === "REJECTED" || s === "DISABLED" || s === "PAUSED").length;
  await store(shop.id, (d) => {
    // Disconnected or another number while Meta was answering.
    if (d.token !== saved.token) return;
    if (waiting) delete d.ready;
    else d.ready = setId(shop);
  });
  return { waiting, refused };
}

// ---------------------------------------------------------------- connection
export const ID_PATTERN = /^\d{5,25}$/;
export const WA_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,600}$/;
export interface WhatsAppStatus {
  connected: boolean;
  number: string;
  name: string;
  ready: boolean;
  waiting: number;
  refused: number;
  error: string;
}
export async function whatsappStatus(shop: Shop): Promise<WhatsAppStatus> {
  const before = await read(shop.id);
  let found = { waiting: 0, refused: 0 }, error = "";
  if (before.token)
    try {
      found = await check(shop);
    } catch (e) {
      error = e instanceof Error ? e.message : "Meta did not answer.";
    }
  const d = await read(shop.id);
  return { connected: !!d.token, number: d.number ?? "", name: d.name ?? "", ready: !!d.token && d.ready === setId(shop), ...found, error: error || d.lastError || "" };
}
export async function connectWhatsApp(shop: Shop, input: { phoneId: string; businessId: string; token: string; pin?: string }) {
  // The number must belong to this business account, otherwise texts and number would not fit together.
  const list = (await call(input.token, `${input.businessId}/phone_numbers?limit=100`)) as { data?: { id: string; display_phone_number?: string; verified_name?: string }[] };
  const phone = list.data?.find((p) => p.id === input.phoneId);
  if (!phone) throw new StoreError("This phone number ID is not in this WhatsApp account. Check both numbers.");
  const { status } = await call(input.token, `${input.phoneId}?fields=status`);
  if (status !== "CONNECTED")
    await call(input.token, `${input.phoneId}/register`, { messaging_product: "whatsapp", pin: input.pin || String(randomInt(1_000_000)).padStart(6, "0") });
  await store(shop.id, (d) => {
    for (const key of Object.keys(d)) delete d[key as keyof WhatsAppDoc];
    Object.assign(d, { phoneId: input.phoneId, businessId: input.businessId, token: seal(input.token), number: phone.display_phone_number ?? "", name: phone.verified_name ?? "" });
  });
}
export const disconnectWhatsApp = (siteId: string) =>
  store(siteId, (d) => {
    for (const key of Object.keys(d)) delete d[key as keyof WhatsAppDoc];
  });

// May the checkout offer WhatsApp? Only when every text is approved. Until then Meta is asked again
// now and then, so the choice appears by itself.
const AGAIN = 10 * 60_000;
export async function whatsappOffered(shop: Shop, later: (work: () => Promise<unknown>) => void) {
  const d = await read(shop.id);
  if (!d.token) return false;
  if (d.ready === setId(shop)) return true;
  if (Date.now() - (d.checkedAt ?? 0) > AGAIN) {
    await store(shop.id, (x) => void (x.checkedAt = Date.now()));
    later(() => check(shop).catch(() => {}));
  }
  return false;
}
// The message of the step the order is on. false = not connected, nothing was tried.
export async function sendWhatsApp(shop: Shop, order: ShopOrder, code: string) {
  const d = await read(shop.id);
  if (!d.token || order.status === "new" || order.status === "cancelled") return false;
  const enabled = new Set(shop.languages.map(flowLocale));
  const locale = enabled.has(flowLocale(order.locale)) ? flowLocale(order.locale) : [...enabled][0];
  const t = template(shop, order.status, locale);
  try {
    await call(unseal(d.token), `${d.phoneId}/messages`, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: waNumber(order.customer.phone),
      type: "template",
      template: {
        name: t.name,
        language: { code: t.language },
        components: [
          { type: "body", parameters: [{ type: "text", text: String(order.number) }] },
          ...(shop.link ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }] : []),
        ],
      },
    });
  } catch (error) {
    const said = error instanceof Error ? error.message : "Not sent.";
    await store(shop.id, (x) => void (x.lastError = said));
    throw error;
  }
  if (d.lastError) await store(shop.id, (x) => void delete x.lastError);
  return true;
}
