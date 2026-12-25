import { z } from "zod";
import { after } from "next/server";
import { onShopOrder } from "@/lib/builder/crm/events";
import {
  assertSameOrigin,
  clientIp,
  errorResponse,
  readJson,
  StoreError,
} from "@/lib/builder/server";
import { readSiteProject } from "@/lib/builder/products/public";
import { readRegistry } from "@/lib/builder/sites";
import { limitShopOrders, validateFormToken } from "@/lib/builder/submissions";
import {
  confirmToBuyer,
  createShopOrder,
  deliveryZones,
  notifyShop,
  priceLine,
  updateShopOrder,
  zonePrice,
} from "@/lib/builder/shop";
import { chooseWay, livePlan } from "@/lib/builder/delivery-plan";
import { countryName, wayText } from "@/lib/builder/delivery-ways";
import { zoneForAddress } from "@/lib/builder/shop-zones";
import { orderCode, orderLinkBase, readFlow } from "@/lib/builder/order-flow";
import { flowText } from "@/lib/builder/order-flow-shared";
import { adminBase } from "@/lib/builder/approvals/hooks";
import { buyerBotReady, buyerLink } from "@/lib/builder/telegram-shared";
import { shopOf, whatsappOffered } from "@/lib/builder/whatsapp";
import { lookupCompany } from "@/lib/builder/lv-register";
import { formMessage, uiText } from "@/lib/builder/i18n";
export const runtime = "nodejs";

// Public checkout of a shop website (no online payment). The browser sends only what was
// chosen (product, options, quantity, delivery zone); prices, delivery and totals are
// recomputed from the published pages. Protected like enquiry forms: signed page token,
// honeypot, per-visitor limit.
const text = (max: number) => z.string().trim().max(max);
const schema = z.object({
  site: z.string().min(1).max(40),
  pageId: z.string().min(1).max(100),
  token: z.string().max(1000),
  website: z.string().max(500).default(""),
  locale: z.string().max(10).optional(),
  items: z
    .array(
      z.object({
        pageId: z.string().min(1).max(100),
        sectionId: z.string().min(1).max(100),
        name: text(300).min(1),
        options: z.array(text(300)).max(20).default([]),
        qty: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(30),
  customer: z.object({
    type: z.enum(["private", "company"]),
    name: text(160).min(1),
    phone: z.string().trim().regex(/^\+?[\d\s().-]{6,40}$/),
    email: z.union([z.literal(""), z.email().max(254)]),
    // Instant checkout popup: the company's registration number (11 digits, Latvia).
    reg: z.string().trim().regex(/^\d{11}$/).optional(),
  }),
  delivery: z.object({
    method: z.enum(["pickup", "delivery"]),
    address: text(500).default(""),
    zone: text(200).default(""),
    flat: text(200).default(""),
    point: z
      .object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
      .nullish(),
    // Websites with delivery ways (delivery-ways.ts).
    way: text(40).default(""),
    country: text(2).default(""),
    locker: text(40).default(""),
  }),
  comment: text(2000).default(""),
  consents: z.array(text(400)).max(5).default([]),
  notify: z.enum(["whatsapp", "telegram"]).optional(),
  // Sent by the instant checkout popup (no cart): the order is placed from the page the buyer is on.
  via: z.literal("popup").optional(),
});
// Where this shop can really write to a buyer: only these are offered in the checkout.
async function buyerChannels(siteId: string, project: Awaited<ReturnType<typeof publishedSite>>, request: Request) {
  const [flow, site] = [await readFlow(siteId), (await readRegistry()).sites.find((s) => s.id === siteId)];
  if (!flow.messages || !site) return [];
  const shop = shopOf(siteId, project, flow.on ? await orderLinkBase(site, request.headers) : "");
  const [whatsapp, telegram] = await Promise.all([whatsappOffered(shop, after), buyerBotReady(adminBase(request))]);
  return [...(whatsapp ? (["whatsapp"] as const) : []), ...(telegram ? (["telegram"] as const) : [])];
}
async function publishedSite(siteId: string) {
  const site = (await readRegistry()).sites.find((s) => s.id === siteId);
  if (!site) throw new StoreError("Form unavailable.", 404);
  // Pages as visitors see them: product prices, options and pages come from the catalogue.
  return readSiteProject(siteId, site.key);
}
// Address of the buyer's order page, when the shop uses it (order-flow.ts).
async function orderLink(siteId: string, order: Parameters<typeof orderCode>[0], headers: Headers) {
  if (!(await readFlow(siteId)).on) return "";
  const site = (await readRegistry()).sites.find((s) => s.id === siteId);
  return site ? (await orderLinkBase(site, headers)) + orderCode(order) : "";
}
// Delivery zones of the website's delivery block (contact-v20), for the checkout's zone
// choice. Public data that is already shown on the delivery page.
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const siteId = url.searchParams.get("site") || "";
    const project = await publishedSite(siteId);
    const found = deliveryZones(project, url.searchParams.get("locale") || "");
    return Response.json(
      {
        zones: (found?.zones || []).map((z) => ({
          name: z.name,
          price: Number.isNaN(z.price) ? null : z.price,
          from: Number.isNaN(z.from) ? null : z.from,
          priceText: z.priceText,
          term: z.term,
        })),
        freeText: found?.freeText || "",
        // For the instant checkout popup: towns per zone, the pickup point, the shop's name.
        places: found?.places || [],
        pickup: found?.pickup || null,
        shop: project.brand.name,
        notify: await buyerChannels(siteId, project, request),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  let locale: string | undefined;
  try {
    assertSameOrigin(request);
    const raw = (await readJson(request, 60000)) as { locale?: unknown };
    locale = typeof raw?.locale === "string" ? raw.locale : undefined;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new StoreError("Check the form fields.");
    const input = parsed.data;
    if (input.website)
      return Response.json({ ok: true, message: "Thank you." });
    if (!validateFormToken(input.token, input.pageId, input.site))
      throw new StoreError("Please reload the page and try again.", 403);
    const siteProject = input.notify && (await publishedSite(input.site));
    // Only a way that works now; the choice may have been on an old page.
    const notify = siteProject && (await buyerChannels(input.site, siteProject, request)).find((way) => way === input.notify);
    const plan = await livePlan(input.site);
    if (!plan && input.delivery.method === "delivery" && !input.delivery.address)
      throw new StoreError("Please fill in all required fields.");
    const project = await publishedSite(input.site);
    // The order is placed from a published checkout page (pricing-v24) of this website, or — on a
    // website with the instant checkout popup — from the published page the order button is on.
    const popup = input.via === "popup";
    if (popup && project.store?.checkout !== "popup")
      throw new StoreError("Form unavailable.", 404);
    const checkout = project.pages.find(
      (p) =>
        p.id === input.pageId &&
        !p.deletedAt &&
        !!p.published &&
        (popup ||
          p.published.sections.some((s) => s.variant === "pricing-v24" && !s.hidden)),
    );
    if (!checkout || project.forms?.enabled === false)
      throw new StoreError("Form unavailable.", 404);
    locale = checkout.published!.locale;
    if (popup && input.customer.type === "company" && !input.customer.reg)
      throw new StoreError("Please fill in all required fields.");
    await limitShopOrders(clientIp(request));
    const priced = input.items.map((line) => priceLine(project, line));
    const currency = priced[0].currency;
    const items = priced.map((p) => p.item);
    const subtotal =
      Math.round(items.reduce((sum, i) => sum + i.total, 0) * 100) / 100;
    // Delivery price: the chosen zone of the delivery block, with its free-from threshold
    // applied to this order's products total (the same rule as the calculator on the page).
    // The popup does not choose a zone: it follows from the address (shop-zones.ts), decided here.
    let zone = "",
      price = 0;
    // Delivery ways: the chosen way is checked for this address again.
    const chosenWay = plan ? await chooseWay(plan, input.delivery, subtotal) : null;
    if (chosenWay) {
      zone = wayText(locale).name(chosenWay.way);
      price = chosenWay.price;
    } else if (input.delivery.method === "delivery") {
      const found = deliveryZones(project, locale);
      const zones = found?.zones || [];
      if (zones.length) {
        const chosen = popup
          ? zones[
              zoneForAddress(
                input.delivery.address,
                found!.places,
                zones.length,
                input.delivery.point,
                found!.pickup.point,
              ).zone
            ]
          : zones.find((z) => z.name === input.delivery.zone);
        if (!chosen) throw new StoreError("Please fill in all required fields.");
        zone = chosen.name;
        price = zonePrice(chosen, subtotal);
      }
    }
    // Company of the popup: name and address from the register of enterprises when it answers.
    let company: { reg: string; name: string; address: string } | undefined;
    if (popup && input.customer.type === "company" && input.customer.reg) {
      company = { reg: input.customer.reg, name: "", address: "" };
      const found = await lookupCompany(input.customer.reg).catch(() => null);
      if (found && !found.found) throw new StoreError("Check the registration number.");
      if (found?.found) {
        if (!found.active) throw new StoreError("Check the registration number.");
        company = { reg: found.reg, name: found.name, address: found.address };
      }
    }
    const total = Math.round((subtotal + price) * 100) / 100;
    const order = await createShopOrder(input.site, {
      locale,
      pageId: checkout.id,
      currency,
      items,
      subtotal,
      total,
      customer: {
        type: input.customer.type,
        name: input.customer.name,
        phone: input.customer.phone,
        email: input.customer.email,
        ...(company ? { company } : {}),
      },
      delivery: chosenWay
        ? {
            method: chosenWay.way.kind === "pickup" ? "pickup" : "delivery",
            address:
              chosenWay.way.kind === "pickup"
                ? chosenWay.way.address || ""
                : chosenWay.locker
                  ? `${chosenWay.locker.name}, ${chosenWay.locker.address}`
                  : [input.delivery.address, input.delivery.country === plan!.origin.country ? "" : countryName(input.delivery.country, locale)].filter(Boolean).join(", "),
            ...(input.delivery.flat && !chosenWay.locker ? { flat: input.delivery.flat } : {}),
            ...(chosenWay.point ? { point: chosenWay.point } : {}),
            ...(chosenWay.way.kind === "pickup" && !price ? {} : { zone, price }),
            way: {
              kind: chosenWay.way.kind,
              country: input.delivery.country,
              ...(chosenWay.locker ? { carrier: chosenWay.way.carrier, locker: chosenWay.locker.id } : {}),
            },
          }
        : input.delivery.method === "delivery"
          ? {
              method: "delivery",
              address: input.delivery.address,
              ...(input.delivery.flat ? { flat: input.delivery.flat } : {}),
              ...(input.delivery.point ? { point: input.delivery.point } : {}),
              zone,
              price,
            }
          : { method: "pickup", address: "" },
      comment: input.comment,
      consents: input.consents,
      ...(notify ? { notify } : {}),
      ...(popup ? { via: "popup" as const } : {}),
    });
    // CRM: contact, in-app and Telegram notification, after the response.
    after(() => onShopOrder(input.site, order));
    const email = await notifyShop(
      input.site,
      order,
      project.forms?.recipient || "",
      project.brand.name,
    );
    const link = await orderLink(input.site, order, request.headers).catch(() => "");
    const buyerEmail = await confirmToBuyer(input.site, order, project.brand.name, {
      link: link && flowText(locale).say.follow + link,
      email: project.website?.contactEmail,
      phone: project.website?.phone,
    });
    if (email !== "none" || buyerEmail !== "none")
      await updateShopOrder(input.site, order.id, {
        revision: 0,
        email,
        buyerEmail,
      }).catch(() => {});
    return Response.json({
      ok: true,
      number: order.number,
      subtotal,
      delivery: price,
      zone,
      total,
      currency,
      // Lets this browser put the order into the buyer's account (api/shop/account, claim).
      claim: orderCode(order),
      ...(link ? { link, linkText: flowText(locale).follow } : {}),
      ...(notify === "telegram" ? { telegram: await buyerLink(input.site, order.flow?.key, adminBase(request)).catch(() => "") } : {}),
      message: uiText(locale).orderSent.replace("{n}", String(order.number)),
    });
  } catch (error) {
    const response = errorResponse(error);
    if (!locale) return response;
    const body = (await response.json()) as { error: string };
    return Response.json(
      { error: formMessage(locale, body.error) },
      { status: response.status },
    );
  }
}
