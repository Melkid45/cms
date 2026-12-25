import "server-only";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { withDoc } from "./doc-store";
import {
  FLOW_LOCALES,
  FLOW_STEPS,
  flowDefaults,
  flowText,
  MAX_SIGNATURE,
  nextStep,
  SIGNATURE,
  stepMessage,
  stepName,
  stepsOf,
  warrantyRows,
  type FlowSettings,
} from "./order-flow-shared";
import { pageHref } from "./i18n";
import { readPublicProject } from "./products/public";
import { readCatalog } from "./products/store";
import { pushSite } from "./push";
import { siteAddress } from "./seo/server";
import { sharedToken, telegramCall } from "./crm/telegram";
import { sendWhatsApp, shopOf } from "./whatsapp";
import { siteDirectory, StoreError } from "./server";
import { changeShopOrder, listShopOrders, type ShopOrder } from "./shop";
import { mailConnection } from "./smtp";
import type { Company } from "./sites";
import type { Project } from "./types";

// Order flow of a shop (BUILDER.md → Order flow): steps, the buyer's order page behind a personal
// link, courier position, signature, warranty certificate, invoice, a message at every step.
const docId = (siteId: string) => `order-flow:${siteId}`;
const line = (max: number) => z.string().trim().max(max);
const words = (max: number) => z.partialRecord(z.enum(FLOW_LOCALES), line(max));
export const flowInput = z
  .object({
    revision: z.number().int().nonnegative(),
    on: z.boolean(),
    ready: z.boolean(),
    shipped: z.boolean(),
    map: z.boolean(),
    sign: z.boolean(),
    warranty: z.boolean(),
    invoice: z.boolean(),
    messages: z.boolean(),
    names: z.partialRecord(z.enum(FLOW_STEPS), words(40)),
    seller: z.object({ name: line(160), reg: line(40), vat: line(40), address: line(240), phone: line(60), email: line(160), bank: line(120), iban: line(60) }),
    months: z.object({ private: z.number().int().min(0).max(120), company: z.number().int().min(0).max(120) }),
    terms: words(6000),
    vat: z.number().min(0).max(50).nullable(),
    invoicePrefix: line(12),
    nextInvoice: z.number().int().min(1).max(9999999),
    invoiceDays: z.number().int().min(0).max(180),
  })
  .strict();
export const readFlow = (siteId: string) => withDoc(docId(siteId), flowDefaults, (data): FlowSettings => ({ ...flowDefaults(), ...data }), false);
export const saveFlow = (siteId: string, input: FlowSettings) =>
  withDoc(docId(siteId), flowDefaults, (data) => {
    if (input.revision !== data.revision) throw new StoreError("These settings were changed elsewhere. Reload the page first.", 409);
    // A number that was given out never comes again.
    if (data.invoicePrefix === input.invoicePrefix && input.nextInvoice < data.nextInvoice) throw new StoreError(`Invoice numbers up to ${data.nextInvoice - 1} are already used.`);
    Object.assign(data, input, { revision: data.revision + 1 });
    return { ...data };
  });
const takeInvoice = (siteId: string) =>
  withDoc(docId(siteId), flowDefaults, (data) => {
    const number = `${data.invoicePrefix}${data.nextInvoice}`;
    data.nextInvoice += 1;
    // An open settings form must not put the old number back.
    data.revision += 1;
    return number;
  });
// The shop's details known from the website, for fields that are still empty.
export function knownSeller(project: Project, register?: Company["register"]): Partial<FlowSettings["seller"]> {
  const b = project.seo?.business;
  return {
    name: register?.name || b?.legalName || b?.name || project.brand.name,
    reg: register?.number || "",
    address: register?.address ? register.address : b?.street ? [b.street, b.city, b.postalCode].filter(Boolean).join(", ") : project.website?.address || "",
    phone: b?.phone || project.website?.phone || "",
    email: b?.email || project.website?.contactEmail || "",
  };
}

type SiteRef = { id: string; key: string };
export async function orderLinkBase(site: SiteRef, headers: Headers) {
  const project = await readPublicProject(site.id, site.key);
  return (await siteAddress(site, project, headers)).absolute(`/site/${site.key}/my-order/`);
}
export const orderCode = (order: ShopOrder) => `${order.number}-${order.flow?.key ?? ""}`;

// Photo and main parts of each ordered product: by its own page, else by its name (catalogue cards).
// A part the buyer chose as an option comes from the order, not from here.
export async function withProducts(siteId: string, orders: ShopOrder[], locale?: string): Promise<ShopOrder[]> {
  const { products } = await readCatalog(siteId);
  const find = (item: ShopOrder["items"][number]) =>
    products.find((p) => Object.values(p.pages).includes(item.pageId)) ?? products.find((p) => Object.values(p.text).some((t) => t.name === item.name));
  return orders.map((order) => ({
    ...order,
    items: order.items.map((item) => {
      const product = find(item);
      if (!product) return item;
      const text = product.text[(locale ?? order.locale) as "lv"] ?? product.text.en ?? product.text[order.locale as "lv"] ?? Object.values(product.text)[0];
      const chosen = new Set(item.options.length ? product.options.flatMap((o) => o.choices.flatMap((c) => Object.values(c.name))) : []);
      return { ...item, image: product.images[0], specs: (text?.topSpecs ?? []).filter((s) => s.value && !chosen.has(s.value)) };
    }),
  }));
}

// ---------------------------------------------------------------- what the shop does with an order
const clock = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/);
const ref = { id: z.string().min(1).max(100), revision: z.number().int().nonnegative() };
export const flowAction = z.discriminatedUnion("action", [
  // The next step; `step` is what the person saw, so a double tap does not skip one.
  z.object({ ...ref, action: z.literal("next"), step: z.enum(FLOW_STEPS), sign: z.string().max(MAX_SIGNATURE).regex(SIGNATURE).optional(), name: line(160).optional() }).strict(),
  z.object({ ...ref, action: z.literal("due"), date: z.string().regex(/^(\d{4}-\d\d-\d\d)?$/), from: clock, to: clock }).strict(),
  z.object({ ...ref, action: z.literal("rows"), rows: z.array(z.object({ name: line(200).min(1), sn: line(80), months: z.number().int().min(0).max(120) })).max(60) }).strict(),
  z.object({ ...ref, action: z.literal("invoice") }).strict(),
  z.object({ id: ref.id, action: z.literal("position"), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict(),
]);
export async function runFlow(siteId: string, input: z.infer<typeof flowAction>, person?: { id: string; name: string }) {
  const settings = await readFlow(siteId);
  if (!settings.on) throw new StoreError("Switch on the order page first: Order steps.");
  if (input.action === "invoice") {
    if (!settings.invoice) throw new StoreError("Invoices are switched off.");
    if (!settings.seller.name || !settings.seller.reg || !settings.seller.address) throw new StoreError("Fill in your company details first: Order steps, Your company.");
    if (settings.vat === null) throw new StoreError("Choose the VAT rate first: Order steps, Invoice.");
    const order = (await listShopOrders(siteId)).find((o) => o.id === input.id);
    if (!order) throw new StoreError("Order not found.", 404);
    if (order.revision !== input.revision) throw new StoreError("This order was updated elsewhere. Refresh first.", 409);
    if (order.flow?.invoice) return { order, changed: false };
    const number = await takeInvoice(siteId);
    const billed = await changeShopOrder(siteId, input.id, input.revision, (o, now) => {
      o.flow.invoice = { number, at: now, vat: settings.vat! };
    });
    return { order: billed, changed: false };
  }
  let changed = false;
  const order = await changeShopOrder(siteId, input.id, input.action === "position" ? null : input.revision, (o, now) => {
    if (input.action === "position") {
      if (o.status !== "shipped" || !settings.map) throw new StoreError("This order is not on the way.", 409);
      o.flow.courier = { lat: input.lat, lon: input.lon, at: now };
    } else if (input.action === "due") {
      if (input.date) o.flow.due = { date: input.date, from: input.from, to: input.from ? input.to : "" };
      else delete o.flow.due;
    } else if (input.action === "rows") o.flow.rows = input.rows;
    else {
      if (nextStep(settings, o) !== input.step) throw new StoreError("This order has already moved on. Refresh first.", 409);
      if (input.step === "done" && settings.sign && input.sign) o.flow.sign = { path: input.sign, name: input.name || o.customer.name, at: now };
      if (person && (input.step === "shipped" || (input.step === "done" && !o.flow.driver && o.delivery.method === "delivery"))) o.flow.driver = { id: person.id, name: person.name };
      o.status = input.step;
      o.history.push({ at: now, status: input.step });
      delete o.flow.courier;
      changed = true;
    }
  });
  return { order, changed };
}
// The buyer hears about the step the order is on now: by e-mail when the shop uses order pages, in
// Telegram after "Start" in the shared bot, in WhatsApp when the buyer chose it and the shop
// connected its number. Best effort: the step itself is saved.
export async function tellBuyer(site: SiteRef, order: ShopOrder, headers: Headers) {
  const settings = await readFlow(site.id);
  if (!settings.messages || order.status === "new" || order.status === "cancelled") return;
  const project = await readPublicProject(site.id, site.key);
  const base = settings.on ? await orderLinkBase(site, headers) : "";
  const text = stepMessage(order, base && base + orderCode(order));
  const chat = order.flow?.telegram, bot = sharedToken();
  const results = await Promise.all([
    settings.on && order.customer.email ? mailStep(site, order, settings, project, text) : false,
    chat && bot
      ? telegramCall(bot, "sendMessage", { chat_id: chat, text: `${project.brand.name.slice(0, 80)}\n${text}`, disable_web_page_preview: true }).then(() => true, () => null)
      : false,
    order.notify === "whatsapp" ? sendWhatsApp(shopOf(site.id, project, base), order, orderCode(order)).catch(() => null) : false,
  ]);
  // true = sent, null = failed, false = this way is not used.
  if (results.every((r) => r === false)) return;
  const state = results.includes(null) ? "failed" : "sent";
  await changeShopOrder(site.id, order.id, null, (o, now) => {
    o.flow.messages = [...(o.flow.messages ?? []), { at: now, status: order.status, state, text } as const].slice(-20);
  }).catch(() => {});
}
async function mailStep(site: SiteRef, order: ShopOrder, settings: FlowSettings, project: Project, text: string): Promise<boolean | null> {
  if (order.status === "new" || order.status === "cancelled") return false;
  let connection: Awaited<ReturnType<typeof mailConnection>> = null;
  try {
    connection = await mailConnection(site.id);
    // No mail set up: nothing was tried, nothing to report.
    if (!connection) return false;
    const shop = project.brand.name.replace(/[\r\n]/g, " ").slice(0, 80);
    await connection.transport.sendMail({
      from: connection.from,
      to: order.customer.email,
      replyTo: settings.seller.email || project.website?.contactEmail || connection.replyTo || undefined,
      subject: `${shop}: ${flowText(order.locale).order} ${order.number}, ${stepName(settings, order, order.status, order.locale)}`,
      text: `${text}\n\n${[shop, settings.seller.phone || project.website?.phone].filter(Boolean).join("\n")}`,
    });
    return true;
  } catch {
    return null;
  } finally {
    connection?.transport.close();
  }
}
// The buyer pressed Start in the shared bot with the key of their order.
export async function joinBuyerChat(site: SiteRef, key: string, chatId: string) {
  const order = (await listShopOrders(site.id)).find((o) => o.flow?.key && sameKey(o.flow.key, key));
  if (!order) return null;
  await changeShopOrder(site.id, order.id, null, (o) => {
    o.flow.telegram = chatId;
  });
  return { id: order.id, number: order.number, locale: order.locale, shop: (await readPublicProject(site.id, site.key)).brand.name };
}
const sameKey = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const leaveBuyerChat = (siteId: string, orderId: string, chatId: string) =>
  changeShopOrder(siteId, orderId, null, (o) => {
    if (o.flow.telegram === chatId) delete o.flow.telegram;
  }).catch(() => {});

// Notification on the couriers' phones: the order can be taken. The text has no buyer's data.
export async function tellCouriers(siteId: string, order: ShopOrder) {
  const settings = await readFlow(siteId);
  if (!settings.on || order.delivery.method !== "delivery" || order.status === "shipped") return;
  if (nextStep(settings, order) !== (settings.shipped ? "shipped" : "done")) return;
  await pushSite(siteId, { title: `Order ${order.number}`, text: "Ready for delivery", href: "/dashboard/deliveries", tag: `delivery-${order.id}` }, "delivery", true);
}

// ---------------------------------------------------------------- the buyer's order page
// A white logo is invisible on the page and on paper: then it is printed black.
const logos = new Map<string, boolean>();
async function lightLogo(siteId: string, url: string) {
  const id = new RegExp(`^/api/builder/media/${siteId}/([a-f0-9-]{36})$`).exec(url)?.[1];
  if (!id) return false;
  const known = logos.get(url);
  if (known !== undefined) return known;
  let light = false;
  try {
    const file = await readFile(path.join(siteDirectory(siteId), "media", `${id}.webp`));
    const { data } = await sharp(file).resize({ width: 120 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * data[i + 3];
      weight += data[i + 3];
    }
    // Light and with a transparent background (a photo-like logo keeps its colours).
    light = weight > 0 && sum / weight > 200 && weight / (data.length / 4) < 230;
  } catch {}
  if (logos.size > 500) logos.clear();
  logos.set(url, light);
  return light;
}
// The website's main colour when white text can be read on it.
function accentOf(color: string) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "#15171c";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 150 ? `#${hex}` : "#15171c";
}
export async function findOrder(siteId: string, code: string) {
  const [, number, key] = /^(\d{1,9})-([\w-]{22})$/.exec(code) ?? [];
  if (!key) return null;
  const settings = await readFlow(siteId);
  if (!settings.on) return null;
  const order = (await listShopOrders(siteId)).find((o) => o.number === Number(number));
  const real = order?.flow?.key;
  if (!order || !real || real.length !== key.length || !timingSafeEqual(Buffer.from(real), Buffer.from(key))) return null;
  return { order, settings };
}
type Found = NonNullable<Awaited<ReturnType<typeof findOrder>>>;
// Only what the buyer may see: no internal note, no ids.
export function orderStatus({ order, settings }: Found) {
  const flow = order.flow!;
  const steps = stepsOf(settings, order);
  const now = steps.findIndex((s) => s === order.status);
  return {
    status: order.status,
    steps: steps.map((step, i) => ({
      id: step,
      name: stepName(settings, order, step, order.locale),
      done: i <= now,
      at: i <= now ? (order.history.findLast((h) => h.status === step)?.at ?? "") : "",
    })),
    due: flow.due ?? null,
    courier: settings.map && order.status === "shipped" ? (flow.courier ?? null) : null,
    warranty: settings.warranty && order.status === "done",
    invoice: settings.invoice && !!flow.invoice,
    messages: (flow.messages ?? []).filter((m) => m.state === "sent").map((m) => ({ at: m.at, text: m.text })),
  };
}
export type OrderStatusView = ReturnType<typeof orderStatus>;
export async function orderView(site: SiteRef, found: Found, project: Project, headers: Headers) {
  const { settings } = found;
  const [order] = await withProducts(site.id, [found.order]);
  const address = await siteAddress(site, project, headers);
  const logo = project.brand.logo || "";
  const known = knownSeller(project);
  const seller = { ...settings.seller };
  for (const key of ["name", "address", "phone", "email"] as const) seller[key] ||= known[key] ?? "";
  const accounts = project.pages.filter((p) => p.sections.some((s) => s.variant === "contact-v26" && !s.hidden));
  const account = accounts.find((p) => p.locale === order.locale) ?? accounts[0];
  return {
    ...orderStatus(found),
    code: orderCode(found.order),
    // In nobody's account yet.
    free: !order.customerId,
    // Messages are on / the buyer already gets them in Telegram.
    writes: settings.messages,
    telegram: !!order.flow?.telegram,
    number: order.number,
    createdAt: order.createdAt,
    locale: order.locale,
    // UTC = the shop never chose a time zone.
    zone: project.website?.timeZone && project.website.timeZone !== "UTC" ? project.website.timeZone : "Europe/Riga",
    currency: order.currency,
    items: order.items.map((i) => ({ name: i.name, options: i.options, qty: i.qty, unitPrice: i.unitPrice, total: i.total, image: i.image ?? "" })),
    subtotal: order.subtotal,
    total: order.total ?? order.subtotal,
    method: order.delivery.method,
    delivery: {
      name: order.delivery.zone ?? "",
      price: order.delivery.price ?? 0,
      address: [order.delivery.address, order.delivery.flat].filter(Boolean).join(", "),
      point: order.delivery.point ?? null,
    },
    customer: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email, company: order.customer.company ?? null },
    rows: found.order.flow?.rows ?? warrantyRows(order, settings),
    sign: found.order.flow?.sign ?? null,
    bill: found.order.flow?.invoice ?? null,
    seller,
    terms: settings.terms[order.locale as "lv"] ?? "",
    invoiceDays: settings.invoiceDays,
    shop: {
      id: site.id,
      name: project.brand.name,
      logo,
      lightLogo: !!logo && (await lightLogo(site.id, logo)),
      color: accentOf(project.brand.primary),
      home: address.link(`/site/${site.key}`) || "/",
      page: address.link(`/site/${site.key}/my-order/${orderCode(found.order)}`),
      // The website's account page (contact-v26), if it has one.
      account: account ? address.link(pageHref(project, site.key, account)) : "",
    },
  };
}
export type OrderView = Awaited<ReturnType<typeof orderView>>;
