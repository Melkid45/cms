import "server-only";
import { z } from "zod";
import type { Identity } from "./access";
import { nextStep, stepMessage, type FlowSettings } from "./order-flow-shared";
import { flowAction, orderCode, orderLinkBase, readFlow, runFlow } from "./order-flow";
import { StoreError } from "./server";
import { listShopOrders, type ShopOrder } from "./shop";

// What a courier sees (ACCESS.md → Staff): orders that wait for delivery, the ones this person
// drives now, and the ones this person delivered. Nothing else about the shop's orders or buyers.
type Person = Pick<Identity, "id" | "name" | "areas">;
const ref = { id: z.string().min(1).max(100), revision: z.number().int().nonnegative() };
export const deliveryAction = z.discriminatedUnion("action", [
  z.object({ ...ref, action: z.literal("take") }).strict(),
  // The signature is checked by flowAction.
  z.object({ ...ref, action: z.literal("done"), sign: z.string().max(40000).optional() }).strict(),
  z.object({ id: ref.id, action: z.literal("position"), lat: z.number(), lon: z.number() }).strict(),
]);
const waits = (settings: FlowSettings, o: ShopOrder) => {
  if (o.delivery.method !== "delivery" || o.status === "shipped") return false;
  const next = nextStep(settings, o);
  return next === "shipped" || (next === "done" && !settings.shipped);
};
// The client and the super admin see every courier's orders.
const mine = (person: Person, o: ShopOrder) => !person.areas || o.flow?.driver?.id === person.id;
// On the way without a name: the shop pressed the button itself, any courier may finish it.
const drives = (person: Person, o: ShopOrder) => o.delivery.method === "delivery" && o.status === "shipped" && (mine(person, o) || !o.flow?.driver);
const doneAt = (o: ShopOrder) => o.history.findLast((h) => h.status === "done")?.at ?? o.updatedAt;
const when = (o: { due: { date: string; from: string } | null }) => (o.due ? o.due.date + o.due.from : "9");

export async function deliveries(site: { id: string; key: string }, person: Person, headers: Headers) {
  const settings = await readFlow(site.id);
  if (!settings.on) return { on: false, sign: false, map: false, take: false, now: [], past: [] };
  const [orders, base] = await Promise.all([listShopOrders(site.id), orderLinkBase(site, headers)]);
  const now = orders
    .filter((o) => waits(settings, o) || drives(person, o))
    .map((o) => ({
      id: o.id,
      revision: o.revision,
      number: o.number,
      driving: o.status === "shipped",
      name: o.customer.name,
      phone: o.customer.phone,
      address: o.delivery.address,
      flat: o.delivery.flat ?? "",
      point: o.delivery.point ?? null,
      due: o.flow?.due ?? null,
      comment: o.comment,
      items: o.items.map((i) => ({ name: i.name, qty: i.qty })),
      total: o.total ?? o.subtotal,
      currency: o.currency,
      message: o.flow ? stepMessage(o, base + orderCode(o)) : "",
    }))
    .sort((a, b) => Number(b.driving) - Number(a.driving) || when(a).localeCompare(when(b)) || a.number - b.number);
  const past = orders
    .filter((o) => o.status === "done" && o.delivery.method === "delivery" && mine(person, o))
    .map((o) => ({
      id: o.id,
      number: o.number,
      at: doneAt(o),
      address: o.delivery.address,
      name: o.customer.name,
      total: o.total ?? o.subtotal,
      currency: o.currency,
      signed: !!o.flow?.sign,
      driver: person.areas ? "" : (o.flow?.driver?.name ?? ""),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 500);
  return { on: true, sign: settings.sign, map: settings.map, take: settings.shipped, now, past };
}
export type Deliveries = Awaited<ReturnType<typeof deliveries>>;

export async function runDelivery(siteId: string, person: Person, input: z.infer<typeof deliveryAction>) {
  const settings = await readFlow(siteId);
  const order = (await listShopOrders(siteId)).find((o) => o.id === input.id);
  const open =
    !!order &&
    (input.action === "take" ? settings.shipped && waits(settings, order) : drives(person, order) || (input.action === "done" && !settings.shipped && waits(settings, order)));
  if (!open) throw new StoreError("This order is no longer yours to deliver. Refresh the list.", 409);
  const parsed = flowAction.safeParse(
    input.action === "position"
      ? input
      : {
          id: input.id,
          revision: input.revision,
          action: "next",
          step: input.action === "take" ? "shipped" : "done",
          ...(input.action === "done" && input.sign ? { sign: input.sign, name: order.customer.name } : {}),
        },
  );
  if (!parsed.success) throw new StoreError("Check the fields.");
  return runFlow(siteId, parsed.data, person);
}
