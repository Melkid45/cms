import { z } from "zod";
import {
  assertSameOrigin,
  clientIp,
  errorResponse,
  readJson,
  StoreError,
} from "@/lib/builder/server";
import { readRegistry } from "@/lib/builder/sites";
import {
  changeCustomerPassword,
  claimOrder,
  CUSTOMER_COOKIE_PATH,
  customerCookie,
  customerFromCookie,
  customerOrders,
  customerPhoto,
  findGuestOrder,
  limitCustomer,
  publicCustomer,
  registerCustomer,
  setCustomerPhoto,
  signInCustomer,
  updateCustomer,
} from "@/lib/builder/customers";
export const runtime = "nodejs";

// Customer accounts of a shop website (buyers): register, sign in, sign out, profile, photo,
// password, own orders, an order into the account (claim: makes the account by itself), and the guest "find my order" lookup. Separate from CMS sign-in:
// own cookie (site_customer_{site}, path /api/shop/account only, HttpOnly, SameSite=Lax),
// own signing secret, own store; it never grants any CMS access.
const site = z.string().regex(/^[a-z0-9]{1,40}$/);
const password = z.string().min(6).max(200);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), site, login: z.string().trim().min(3).max(254), password: z.string().max(200) }),
  z.object({
    action: z.literal("register"),
    site,
    name: z.string().trim().min(1).max(120),
    email: z.email().max(254),
    phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[\d\s().-]{6,40}$/)]),
    password,
  }),
  z.object({ action: z.literal("logout"), site }),
  z.object({
    action: z.literal("profile"),
    site,
    name: z.string().trim().max(120),
    surname: z.string().trim().max(120),
    phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[\d\s().-]{6,40}$/)]),
  }),
  z.object({ action: z.literal("password"), site, current: z.string().max(200), next: password }),
  z.object({
    action: z.literal("lookup"),
    site,
    number: z.coerce.number().int().min(1).max(10000000),
    contact: z.string().trim().min(3).max(254),
  }),
  z.object({ action: z.literal("claim"), site, code: z.string().max(40) }),
  z.object({ action: z.literal("photo"), site, picture: z.string().max(280000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/) }),
]);
async function knownSite(id: string) {
  if (!(await readRegistry()).sites.some((s) => s.id === id))
    throw new StoreError("Not found.", 404);
}
function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
}
function setCookie(siteId: string, value: string, maxAge: number) {
  return `${customerCookie(siteId)}=${encodeURIComponent(value)}; Path=${CUSTOMER_COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
const json = (body: unknown, init: ResponseInit = {}) =>
  Response.json(body, { ...init, headers: { "Cache-Control": "no-store", ...(init.headers || {}) } });

// Language of the page the account is shown on.
const localeOf = (request: Request) => /^[a-z]{2}$/.exec(new URL(request.url).searchParams.get("locale") || "")?.[0];
// Signed-in customer and their orders, or { customer: null }; ?photo = the profile photo.
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const siteId = site.parse(searchParams.get("site") || "");
    await knownSite(siteId);
    const user = await customerFromCookie(siteId, cookieValue(request, customerCookie(siteId)));
    if (searchParams.has("photo")) {
      const photo = user?.photo ? await customerPhoto(siteId, user.id) : null;
      return photo?.length
        ? new Response(new Uint8Array(photo), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } })
        : new Response(null, { status: 404 });
    }
    if (!user) return json({ customer: null });
    return json({ customer: publicCustomer(user), orders: await customerOrders(siteId, user, { locale: localeOf(request), headers: request.headers }) });
  } catch (error) {
    return errorResponse(error instanceof z.ZodError ? new StoreError("Not found.", 404) : error);
  }
}
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const parsed = schema.safeParse(await readJson(request, 300000));
    if (!parsed.success) throw new StoreError("Check the form fields.");
    const input = parsed.data;
    await knownSite(input.site);
    const ip = clientIp(request);
    const ask = { locale: localeOf(request), headers: request.headers };
    if (input.action === "login" || input.action === "register") {
      await limitCustomer(input.site, input.action, ip, input.action === "login" ? 10 : 5, 15);
      const { user, cookie } =
        input.action === "login"
          ? await signInCustomer(input.site, input.login, input.password)
          : await registerCustomer(input.site, input);
      return json(
        { customer: publicCustomer(user), orders: await customerOrders(input.site, user, ask) },
        { headers: { "Set-Cookie": setCookie(input.site, cookie.value, cookie.maxAge) } },
      );
    }
    if (input.action === "lookup") {
      await limitCustomer(input.site, "lookup", ip, 10, 15);
      return json({ order: await findGuestOrder(input.site, input.number, input.contact, ask) });
    }
    if (input.action === "logout")
      return json({ customer: null }, { headers: { "Set-Cookie": setCookie(input.site, "", 0) } });
    const user = await customerFromCookie(input.site, cookieValue(request, customerCookie(input.site)));
    if (input.action === "claim") {
      await limitCustomer(input.site, "claim", ip, 20, 15);
      const claim = await claimOrder(input.site, input.code, user);
      const owner = claim.user ?? user;
      return json(
        { state: claim.state, customer: owner && publicCustomer(owner), orders: owner ? await customerOrders(input.site, owner, ask) : [] },
        claim.cookie ? { headers: { "Set-Cookie": setCookie(input.site, claim.cookie.value, claim.cookie.maxAge) } } : {},
      );
    }
    if (!user) throw new StoreError("Please sign in again.", 401);
    if (input.action === "photo") {
      await limitCustomer(input.site, "photo", ip, 20, 15);
      const u = await setCustomerPhoto(input.site, user.id, input.picture);
      return json({ customer: publicCustomer(u), orders: await customerOrders(input.site, u, ask) });
    }
    if (input.action === "profile") {
      const u = await updateCustomer(input.site, user.id, input);
      return json({ customer: publicCustomer(u), orders: await customerOrders(input.site, u, ask) });
    }
    await limitCustomer(input.site, "password", ip, 5, 15);
    await changeCustomerPassword(input.site, user.id, input.current, input.next);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
