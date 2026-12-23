import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { CARRIERS, COUNTRIES, LOCKER_COUNTRIES, wayPrice, waysFor, type Carrier, type DeliveryPlan } from "./delivery-ways";
import { withDoc } from "./doc-store";
import { findLocker } from "./lockers";
import { addressPoint } from "./lv-register";
import { StoreError } from "./server";

// Delivery ways of a website, one document `delivery:{siteId}`. A website without this document
// (or with every way switched off) keeps its delivery block with zones (shop-delivery.ts).
const empty = (): DeliveryPlan => ({ origin: { country: "LV", address: "", point: null }, ways: [] });
const store = <T>(siteId: string, fn: (d: DeliveryPlan) => T, write = true) => withDoc<DeliveryPlan, T>(`delivery:${siteId}`, empty, fn, write);
const stampOf = (plan: DeliveryPlan) => createHash("sha256").update(JSON.stringify([plan.origin, plan.ways])).digest("hex").slice(0, 16);

const country = z.enum(COUNTRIES as [string, ...string[]]);
const way = z.object({
  id: z.string().regex(/^[a-z0-9-]{4,40}$/),
  kind: z.enum(["pickup", "locker", "courier", "post"]),
  on: z.boolean(),
  carrier: z.enum(Object.keys(CARRIERS) as [Carrier, ...Carrier[]]).optional(),
  address: z.string().trim().max(200).optional(),
  where: z.discriminatedUnion("type", [
    z.object({ type: z.literal("countries"), countries: z.array(country).min(1, "Choose at least one country.").max(COUNTRIES.length) }),
    z.object({ type: z.literal("world") }),
    z.object({ type: z.literal("towns"), country, towns: z.array(z.string().trim().min(1).max(60)).min(1, "Add at least one town.").max(500) }),
    z.object({ type: z.literal("km"), from: z.number().min(0).max(1000), to: z.number().positive("Enter the distance.").max(1000) }),
  ]),
  price: z.number().min(0).max(100000),
  freeFrom: z.number().positive().max(10000000).nullable(),
  term: z.object({ from: z.number().int().min(0).max(999), to: z.number().int().min(0).max(999), unit: z.enum(["minutes", "hours", "days"]) }).nullable(),
});
export const planInput = z.object({
  stamp: z.string().max(32),
  origin: z.object({ country, address: z.string().trim().max(200) }),
  ways: z.array(way).max(30),
});

export const readPlan = (siteId: string) => store(siteId, (d) => ({ plan: d, stamp: stampOf(d) }), false);
// The plan the website uses, or null when it has none.
export async function livePlan(siteId: string): Promise<DeliveryPlan | null> {
  const { plan } = await readPlan(siteId);
  return plan.ways.some((w) => w.on) ? plan : null;
}
export async function savePlan(siteId: string, input: z.infer<typeof planInput>) {
  if (new Set(input.ways.map((w) => w.id)).size !== input.ways.length) throw new StoreError("Reload the page first.", 409);
  for (const w of input.ways) {
    if (w.kind === "locker" && (!w.carrier || w.where.type !== "countries" || w.where.countries.some((c) => !LOCKER_COUNTRIES.includes(c))))
      throw new StoreError("Parcel lockers work in Latvia, Lithuania and Estonia.");
    if (w.kind === "pickup" && !w.address) throw new StoreError("Enter the pickup address.");
    if (w.where.type === "km" && w.where.to <= w.where.from) throw new StoreError("Check the distance: “to” must be more than “from”.");
    if (w.term && w.term.to < w.term.from) throw new StoreError("Check the delivery time.");
  }
  const before = (await readPlan(siteId)).plan.origin;
  let point = before.address === input.origin.address && before.country === input.origin.country ? before.point : null;
  if (!point && input.origin.country === "LV") point = await addressPoint(input.origin.address);
  if (!point && input.ways.some((w) => w.on && w.where.type === "km"))
    throw new StoreError("Prices by distance need the address of your shop. We could not find it in the Latvian address register: write the street, the house number and the town.");
  return store(siteId, (d) => {
    if (stampOf(d) !== input.stamp) throw new StoreError("Delivery was changed elsewhere. Reload the page first.", 409);
    d.origin = { ...input.origin, point };
    d.ways = input.ways.map(({ carrier, address, ...w }) => ({
      ...w,
      ...(w.kind === "locker" ? { carrier } : {}),
      ...(w.kind === "pickup" ? { address } : {}),
      // Free delivery needs no "free from".
      freeFrom: w.price ? w.freeFrom : null,
    }));
    return { plan: d, stamp: stampOf(d) };
  });
}

type To = { country: string; address?: string; point?: { lat: number; lon: number } | null };
// The buyer's point, when a price by distance needs it and the browser did not send one.
export async function locate(plan: DeliveryPlan, to: To): Promise<To> {
  if (to.point || !to.address || to.country !== "LV" || plan.origin.country !== "LV" || !plan.ways.some((w) => w.on && w.where.type === "km")) return to;
  return { ...to, point: await addressPoint(to.address) };
}
// The chosen way of an order, checked again and priced here.
export async function chooseWay(plan: DeliveryPlan, choice: To & { way: string; locker?: string }, subtotal: number) {
  const to = await locate(plan, choice);
  const chosen = waysFor(plan, to).find((w) => w.id === choice.way);
  if (!chosen) throw new StoreError("Please choose the delivery again.");
  const locker = chosen.kind === "locker" ? await findLocker(chosen.carrier!, choice.locker || "") : null;
  if (chosen.kind === "locker" && locker?.country !== choice.country) throw new StoreError("Please choose a parcel locker.");
  if ((chosen.kind === "courier" || chosen.kind === "post") && !choice.address) throw new StoreError("Please fill in all required fields.");
  return { way: chosen, locker, point: to.point ?? null, price: wayPrice(chosen, subtotal) };
}
