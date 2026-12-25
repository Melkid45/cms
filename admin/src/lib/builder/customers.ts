import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import sharp from "sharp";
import { withDoc } from "./doc-store";
import { orderCode, orderLinkBase, orderStatus, readFlow, withProducts } from "./order-flow";
import { dueText, flowText } from "./order-flow-shared";
import { readProject, StoreError } from "./server";
import { definition } from "./catalog";
import { collectionItems } from "./collections";
import { readRegistry } from "./sites";
import type { Project } from "./types";
import { changeShopOrder, listShopOrders, type ShopOrder } from "./shop";

// Customer accounts of a shop website (the buyers, not the CMS team). One document per
// website: `customers:{siteId}` with its own random signing secret, so a customer session
// can never be read as a CMS session (different cookie, different key, different store).
// Passwords: scrypt with a per-user salt; compared in constant time; never stored plain.
export interface Customer {
  id: string;
  email: string;
  name: string;
  surname: string;
  phone: string;
  salt: string;
  // "" = made by itself with the first order: no password yet, sign-in is not possible until one is set.
  hash: string;
  createdAt: string;
  // Version of the profile photo (the picture is in its own document).
  photo?: number;
  // Demo account of a preview website (seeded by its build script).
  demo?: boolean;
}
type Limit = { count: number; until: number };
type CustomersDoc = {
  secret: string;
  users: Customer[];
  limits: Record<string, Limit>;
};
const docId = (siteId: string) => `customers:${siteId}`;
const empty = (): CustomersDoc => ({
  secret: randomBytes(32).toString("base64url"),
  users: [],
  limits: {},
});
export const customerCookie = (siteId: string) => `site_customer_${siteId}`;
export const CUSTOMER_COOKIE_PATH = "/api/shop/account";
const SESSION_DAYS = 30;
const hashPassword = (password: string, salt: string) =>
  new Promise<string>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (error, key) =>
      error ? reject(error) : resolve(key.toString("base64url")),
    ),
  );
const sameText = (a: string, b: string) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export const normEmail = (email: string) => email.trim().toLowerCase();
const digits = (s: string) => s.replace(/\D/g, "");
export const publicCustomer = (u: Customer) => ({
  email: u.email,
  name: u.name,
  surname: u.surname,
  phone: u.phone,
  demo: !!u.demo,
  hasPassword: !!u.hash,
  photo: u.photo ?? 0,
});

// Per-IP limits (hashed with the store secret), e.g. 10 sign-ins per 15 minutes.
export async function limitCustomer(
  siteId: string,
  scope: string,
  ip: string,
  max: number,
  minutes: number,
) {
  await withDoc(docId(siteId), empty, (data) => {
    const now = Date.now();
    for (const [k, v] of Object.entries(data.limits))
      if (v.until < now) delete data.limits[k];
    const key = createHash("sha256")
      .update(`${data.secret}:${scope}:${ip}`)
      .digest("base64url");
    const limit = data.limits[key] ?? { count: 0, until: now + minutes * 60000 };
    if (limit.count >= max)
      throw new StoreError("Too many attempts. Please try again later.", 429);
    if (!data.limits[key] && Object.keys(data.limits).length >= 10000)
      throw new StoreError("Please try again later.", 429);
    limit.count++;
    data.limits[key] = limit;
  });
}

function sign(secret: string, payload: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
async function session(siteId: string, userId: string) {
  const secret = await withDoc(docId(siteId), empty, (d) => d.secret);
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const payload = `${userId}.${exp}`;
  return { value: `${payload}.${sign(secret, payload)}`, maxAge: SESSION_DAYS * 86400 };
}
// Reads the customer from the cookie value; null when missing, expired or forged.
export async function customerFromCookie(siteId: string, value?: string) {
  if (!value || value.length > 300) return null;
  const [userId, exp, sig] = value.split(".");
  if (!userId || !exp || !sig || Number(exp) < Date.now()) return null;
  return withDoc(
    docId(siteId),
    empty,
    (data) => {
      if (!sameText(sig, sign(data.secret, `${userId}.${exp}`))) return null;
      return data.users.find((u) => u.id === userId) || null;
    },
    false,
  );
}
export async function registerCustomer(
  siteId: string,
  input: { email: string; name: string; phone: string; password: string },
) {
  const email = normEmail(input.email);
  const salt = randomBytes(16).toString("base64url");
  const hash = await hashPassword(input.password, salt);
  const user = await withDoc(docId(siteId), empty, (data) => {
    if (data.users.some((u) => u.email === email))
      throw new StoreError("An account with this e-mail exists — sign in.", 409);
    if (data.users.length >= 20000)
      throw new StoreError("Registration is not available right now.", 503);
    const [name, ...rest] = input.name.trim().split(/\s+/);
    const u: Customer = {
      id: randomUUID(),
      email,
      name: name || "",
      surname: rest.join(" "),
      phone: input.phone.trim(),
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    data.users.push(u);
    return u;
  });
  return { user, cookie: await session(siteId, user.id) };
}
// Same error for an unknown login and a wrong password. The login is an e-mail or a phone.
export async function signInCustomer(
  siteId: string,
  login: string,
  password: string,
) {
  const key = login.includes("@") ? normEmail(login) : digits(login);
  const user = await withDoc(
    docId(siteId),
    empty,
    (data) =>
      data.users.find((u) =>
        login.includes("@") ? u.email === key : key.length >= 6 && digits(u.phone).endsWith(key),
      ) || null,
    false,
  );
  // Hash anyway, so unknown logins take as long as wrong passwords.
  const hash = await hashPassword(password, user?.salt || "no-user-salt");
  if (!user?.hash || !sameText(hash, user.hash))
    throw new StoreError("Wrong login or password.", 401);
  return { user, cookie: await session(siteId, user.id) };
}
export async function updateCustomer(
  siteId: string,
  userId: string,
  patch: { name: string; surname: string; phone: string },
) {
  return withDoc(docId(siteId), empty, (data) => {
    const u = data.users.find((x) => x.id === userId);
    if (!u) throw new StoreError("Please sign in again.", 401);
    u.name = patch.name.trim();
    u.surname = patch.surname.trim();
    u.phone = patch.phone.trim();
    return u;
  });
}
export async function changeCustomerPassword(
  siteId: string,
  userId: string,
  current: string,
  next: string,
) {
  const user = await withDoc(docId(siteId), empty, (d) => d.users.find((u) => u.id === userId) || null, false);
  if (!user) throw new StoreError("Please sign in again.", 401);
  if (user.hash && !sameText(await hashPassword(current, user.salt), user.hash))
    throw new StoreError("The current password is wrong.", 403);
  const salt = randomBytes(16).toString("base64url");
  const hash = await hashPassword(next, salt);
  await withDoc(docId(siteId), empty, (data) => {
    const u = data.users.find((x) => x.id === userId);
    if (!u) throw new StoreError("Please sign in again.", 401);
    if (u.hash !== user.hash) throw new StoreError("The password was just changed. Try again.", 409);
    u.salt = salt;
    u.hash = hash;
  });
}
// Profile photo: a small square picture in a document of its own, shown only to its owner.
const photoDoc = (siteId: string, userId: string) => `customer-photo:${siteId}:${userId}`;
export async function setCustomerPhoto(siteId: string, userId: string, picture: string) {
  let data: string;
  try {
    data = (await sharp(Buffer.from(picture.slice(picture.indexOf(",") + 1), "base64"), { limitInputPixels: 4e6 }).rotate().resize(352, 352, { fit: "cover" }).webp({ quality: 80 }).toBuffer()).toString("base64");
  } catch {
    throw new StoreError("This picture cannot be used. Try another one.");
  }
  await withDoc(photoDoc(siteId, userId), () => ({ data: "" }), (doc) => { doc.data = data; });
  return withDoc(docId(siteId), empty, (d) => {
    const u = d.users.find((x) => x.id === userId);
    if (!u) throw new StoreError("Please sign in again.", 401);
    u.photo = (u.photo ?? 0) + 1;
    return u;
  });
}
export const customerPhoto = (siteId: string, userId: string) =>
  withDoc(photoDoc(siteId, userId), () => ({ data: "" }), (doc) => Buffer.from(doc.data, "base64"), false);
// Creates or resets a demo account (build scripts of preview websites only).
export async function seedDemoCustomer(
  siteId: string,
  input: { email: string; name: string; surname: string; phone: string; password: string },
) {
  const email = normEmail(input.email);
  const salt = randomBytes(16).toString("base64url");
  const hash = await hashPassword(input.password, salt);
  return withDoc(docId(siteId), empty, (data) => {
    data.users = data.users.filter((u) => u.email !== email);
    const u: Customer = { id: randomUUID(), email, name: input.name, surname: input.surname, phone: input.phone, salt, hash, createdAt: new Date().toISOString(), demo: true };
    data.users.push(u);
    return publicCustomer(u);
  });
}

// Photo of an ordered item: the card photo (shop grids), else the first image of its section
// (product page, configurator). Only published content.
function itemImage(project: Project, item: ShopOrder["items"][number]) {
  const section = project.pages
    .find((p) => p.id === item.pageId && p.published)
    ?.published!.sections.find((s) => s.id === item.sectionId);
  const def = section && definition(section.variant);
  if (!section || !def) return "";
  const group = def.repeaters?.[0];
  if (item.kind === "card" && group)
    for (const c of collectionItems(section, def, group)) {
      const f = group.items[c.template]?.fields || [];
      if (String(c.values[f[5]] ?? "").trim() === item.name) return String(c.values[f[1]] ?? "");
    }
  const field = def.fields.find((f) => f.type === "image" && section.values[f.key]);
  return field ? String(section.values[field.key]) : "";
}
// What a buyer may see of their orders (no internal note, no e-mail delivery state). With the order
// page switched on: its steps, date, documents and messages.
async function buyerView(siteId: string, orders: ShopOrder[], { locale = "", headers }: Ask) {
  if (!orders.length) return [];
  const settings = await readFlow(siteId);
  const project = await readProject(siteId);
  const site = (await readRegistry()).sites.find((s) => s.id === siteId);
  const base = settings.on && site ? await orderLinkBase(site, headers).catch(() => "") : "";
  return (await withProducts(siteId, orders, locale || undefined)).map((o) => {
    const lang = locale || o.locale;
    const flow = settings.on && o.flow ? orderStatus({ order: { ...o, locale: lang }, settings }) : null;
    const link = base && o.flow ? base + orderCode(o) : "";
    const t = flowText(lang);
    return {
      number: o.number,
      createdAt: o.createdAt,
      status: o.status,
      history: o.history,
      currency: o.currency,
      items: o.items.map((i) => ({ name: i.name, options: i.options, qty: i.qty, unitPrice: i.unitPrice, total: i.total, kind: i.kind, image: i.image || itemImage(project, i), specs: i.specs ?? [] })),
      subtotal: o.subtotal,
      total: o.total ?? o.subtotal,
      delivery: o.delivery,
      customer: o.customer,
      comment: o.comment,
      ...(flow
        ? {
            flow: {
              steps: flow.steps,
              due: flow.due ? dueText(flow.due, lang) : "",
              messages: flow.messages,
              follow: link && flow.courier ? { url: link, text: t.where } : null,
              docs: link
                ? [
                    ...(flow.warranty ? [{ kind: "warranty", url: `${link}/warranty`, name: t.warranty, note: t.open }] : []),
                    ...(flow.invoice ? [{ kind: "invoice", url: `${link}/invoice`, name: t.invoice, note: t.open }] : []),
                  ]
                : [],
            },
          }
        : {}),
    };
  });
}
type Ask = { locale?: string; headers: Headers };
// An order belongs to the account it was linked to (claimOrder), never to whoever types its e-mail:
// e-mails are not confirmed. Orders from before the links go by e-mail, but only to an account that
// already existed then.
const owns = (u: Customer, o: ShopOrder) =>
  o.customerId === undefined
    ? normEmail(o.customer.email || "") === u.email && (!!u.demo || u.createdAt <= o.createdAt)
    : o.customerId === u.id;
export async function customerOrders(siteId: string, user: Customer, ask: Ask) {
  return buyerView(siteId, (await listShopOrders(siteId)).filter((o) => owns(user, o)), ask);
}
// Links an order to an account. The code ({number}-{key}) is known only to whoever placed the order
// or got its link from the shop. Signed in: the order goes to that account. Not signed in: an account
// without a password is made from the order; when its e-mail already has one, the buyer must sign in.
const CLAIM_DAYS = 30;
export async function claimOrder(siteId: string, code: string, user: Customer | null) {
  const [, number, key] = /^(\d{1,9})-([\w-]{22})$/.exec(code) ?? [];
  const order = key && (await listShopOrders(siteId)).find((o) => o.number === Number(number));
  if (!order || !order.flow?.key || !sameText(order.flow.key, key)) throw new StoreError("Order not found.", 404);
  if (order.customerId) return { state: user?.id === order.customerId ? ("linked" as const) : ("taken" as const) };
  let made: Customer | null = null;
  if (!user) {
    const email = normEmail(order.customer.email || "");
    if (!email || Date.now() - Date.parse(order.createdAt) > CLAIM_DAYS * 864e5) return { state: "none" as const };
    made = await withDoc(docId(siteId), empty, (data) => {
      if (data.users.some((u) => u.email === email) || data.users.length >= 20000) return null;
      const [name, ...rest] = order.customer.name.trim().split(/\s+/);
      const u: Customer = { id: randomUUID(), email, name: name || "", surname: rest.join(" "), phone: order.customer.phone.trim(), salt: "", hash: "", createdAt: new Date().toISOString() };
      data.users.push(u);
      return u;
    });
    if (!made) return { state: "signin" as const };
  }
  const owner = (user ?? made)!;
  let linked = false;
  await changeShopOrder(siteId, order.id, null, (o) => {
    linked = !o.customerId || o.customerId === owner.id;
    if (linked) o.customerId = owner.id;
  });
  if (!linked) return { state: "taken" as const };
  return made ? { state: "created" as const, user: made, cookie: await session(siteId, made.id) } : { state: "linked" as const };
}
// Guest lookup: the order number plus the e-mail or the phone of that order.
export async function findGuestOrder(siteId: string, number: number, contact: string, ask: Ask) {
  const order = (await listShopOrders(siteId)).find((o) => o.number === number);
  const c = contact.trim();
  const ok =
    !!order &&
    (c.includes("@")
      ? !!order.customer.email && normEmail(order.customer.email) === normEmail(c)
      : digits(c).length >= 6 && digits(order.customer.phone).endsWith(digits(c)));
  if (!order || !ok)
    throw new StoreError("Order not found — check the number and the e-mail or phone.", 404);
  // Number and phone are easy to know: the personal link is not given out here.
  const [view] = await buyerView(siteId, [order], ask);
  if (view.flow) Object.assign(view.flow, { follow: null, docs: [] });
  return view;
}
