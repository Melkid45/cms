import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { z } from "zod";
import { canAccessSite, type Identity } from "./access";
import { listAccounts } from "./accounts";
import { withDoc } from "./doc-store";
import { appPushReady, sendToApp } from "./fcm";
import type { StaffArea } from "./staff-areas";
import { StoreError } from "./server";
import { readRegistry } from "./sites";

// Notifications of the phone app (BUILDER.md → Phone app). One document `push` for the whole
// installation: our key pair (made on first use) and the phones that asked for notifications.
// The push services are never called while the document is locked.
// The Android app has a Firebase token instead of a browser subscription: endpoint "fcm:<token>", no keys.
interface Device {
  endpoint: string;
  keys?: { p256dh: string; auth: string };
  // "owner" or an account id. What it may see is checked again at every sending.
  userId: string;
  at: string;
}
interface PushDoc {
  keys?: { publicKey: string; privateKey: string };
  devices: Device[];
}
const store = <T>(fn: (d: PushDoc) => T, write = true) => withDoc<PushDoc, T>("push", () => ({ devices: [] }), fn, write);
const DEVICES_PER_USER = 10;
const DAY = 86400;

// The server sends requests to this address, so only the push services of the browsers are allowed.
const SERVICES = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
const pushService = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && SERVICES.some((s) => s.test(url.hostname));
  } catch {
    return false;
  }
};
const key = z.string().regex(/^[\w-]+=*$/).max(200);
const device = z.union([
  z.object({ endpoint: z.string().max(1000).refine(pushService, "This browser is not supported."), keys: z.object({ p256dh: key, auth: key }) }),
  z.object({ endpoint: z.string().max(1000).regex(/^fcm:[\w:-]{20,}$/) }).strict(),
]);
export const pushAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("on"), device }).strict(),
  z.object({ action: z.literal("off"), endpoint: z.string().max(1000) }).strict(),
  z.object({ action: z.literal("test"), endpoint: z.string().max(1000) }).strict(),
]);

const keyPair = () => store((d) => (d.keys ??= generateVAPIDKeys()));
export const pushPublicKey = async () => (await keyPair()).publicKey;

export interface PushMessage {
  title: string;
  text: string;
  href: string;
  siteId?: string;
  // A newer message with the same tag replaces the older one on the phone.
  tag?: string;
}
async function send(devices: Device[], message: PushMessage) {
  if (!devices.length) return 0;
  const vapidDetails = { subject: process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ? process.env.NEXT_PUBLIC_SITE_URL : "https://harbstone.app", ...(await keyPair()) };
  const payload = JSON.stringify({ ...message, title: message.title.slice(0, 120), text: message.text.slice(0, 300) });
  const gone: string[] = [];
  const sent = await Promise.all(
    devices.map(async ({ endpoint, keys }) => {
      if (!keys) {
        const result = await sendToApp(endpoint.slice(4), { title: message.title.slice(0, 120), text: message.text.slice(0, 300), href: message.href, siteId: message.siteId ?? "", tag: message.tag ?? "" }, DAY);
        if (result === "gone") gone.push(endpoint);
        return result === "sent";
      }
      try {
        await sendNotification({ endpoint, keys }, payload, { vapidDetails, TTL: DAY, urgency: "high", timeout: 8000 });
        return true;
      } catch (error) {
        // The app was removed from the phone or notifications were switched off there.
        if ([404, 410].includes((error as { statusCode?: number }).statusCode ?? 0)) gone.push(endpoint);
        return false;
      }
    }),
  );
  if (gone.length) await store((d) => void (d.devices = d.devices.filter((x) => !gone.includes(x.endpoint))));
  return sent.filter(Boolean).length;
}

export async function runPushAction(user: Identity, input: z.infer<typeof pushAction>) {
  if (input.action === "on") {
    if (!("keys" in input.device) && !appPushReady()) throw new StoreError("Notifications are not switched on for the app yet.", 503);
    await store((d) => {
      // One phone belongs to whoever signed in on it last.
      const others = d.devices.filter((x) => x.endpoint !== input.device.endpoint);
      const mine = others.filter((x) => x.userId === user.id).slice(-(DEVICES_PER_USER - 1));
      d.devices = [...others.filter((x) => x.userId !== user.id), ...mine, { ...input.device, userId: user.id, at: new Date().toISOString() }];
    });
    return;
  }
  if (input.action === "off") {
    await store((d) => void (d.devices = d.devices.filter((x) => x.endpoint !== input.endpoint || x.userId !== user.id)));
    return;
  }
  const mine = await store((d) => d.devices.filter((x) => x.endpoint === input.endpoint && x.userId === user.id), false);
  if (!(await send(mine, { title: "Harbstone", text: "Notifications work on this device.", href: "/dashboard/app", tag: "test" })))
    throw new StoreError("The notification was not delivered. Turn notifications off and on again.", 502);
}

// News for the team (new client, order, task): to the owner's phones. Best effort, like pushSite.
export async function pushOwner(message: PushMessage) {
  try {
    await send(await store((d) => d.devices.filter((x) => x.userId === "owner"), false), message);
  } catch {}
}
// To the owner and the website's clients, never to designers (customer data). Best effort: a failed
// notification never breaks the message or order behind it. Staff get it only for their area.
export async function pushSite(siteId: string, message: Omit<PushMessage, "siteId">, area?: StaffArea, staffOnly = false) {
  try {
    const devices = await store((d) => d.devices, false);
    if (!devices.length) return;
    const site = (await readRegistry()).sites.find((s) => s.id === siteId);
    if (!site) return;
    const allowed = new Set([
      ...(staffOnly ? [] : ["owner"]),
      ...(await listAccounts())
        .filter((a) => !a.disabled && a.role !== "designer" && canAccessSite(a, site) && (a.areas ? !!area && a.areas.includes(area) : !staffOnly))
        .map((a) => a.id),
    ]);
    await send(
      devices.filter((x) => allowed.has(x.userId)),
      { ...message, title: `${site.name}: ${message.title}`, siteId },
    );
  } catch {}
}
