import type { Metadata, Viewport } from "next";
import { OrderChat } from "@/components/order/order-chat";

export const metadata: Metadata = {
  title: { absolute: "Order a website — Harbstone" },
  description:
    "Answer a few questions and get a clear brief for your new website.",
};

// The keyboard makes the page shorter instead of covering the answer.
export const viewport: Viewport = { interactiveWidget: "resizes-content" };

export default function OrderPage() {
  return <OrderChat />;
}
