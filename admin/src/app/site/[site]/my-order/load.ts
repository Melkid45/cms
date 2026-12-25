import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { findOrder, orderView } from "@/lib/builder/order-flow";
import { flowText } from "@/lib/builder/order-flow-shared";
import { adminBase } from "@/lib/builder/approvals/hooks";
import { buyerLink } from "@/lib/builder/telegram-shared";
import { website } from "../public-page";

// /site/{key}/my-order/{number}-{key}, on the website's own domain /my-order/{number}-{key}.
const load = cache(async (key: string, code: string) => {
  const found = await website(key);
  if (!found || found === "suspended") return null;
  const order = await findOrder(found.site.id, code);
  return order && orderView(found.site, order, found.project, await headers());
});
export type OrderParams = { params: Promise<{ site: string; code: string }> };
export async function loadOrder({ params }: OrderParams) {
  const { site, code } = await params;
  return (await load(site, code)) ?? notFound();
}
// Opens the bot that writes at every step; empty when it already writes or the order is over.
export async function telegramButton(order: Awaited<ReturnType<typeof loadOrder>>) {
  if (!order.writes || order.telegram || order.status === "done" || order.status === "cancelled") return "";
  const request = new Request("http://localhost", { headers: await headers() });
  return buyerLink(order.shop.id, order.code.replace(/^\d+-/, ""), adminBase(request)).catch(() => "");
}
// Personal pages: never indexed, and their address is not told to other websites.
export async function orderMetadata({ params }: OrderParams, title: "order" | "warranty" | "invoice"): Promise<Metadata> {
  const { site, code } = await params;
  const order = await load(site, code);
  return {
    title: order ? { absolute: `${flowText(order.locale)[title]} ${title === "invoice" && order.bill ? order.bill.number : order.number}, ${order.shop.name}` } : "Page not found",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}
