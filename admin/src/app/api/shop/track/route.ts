import { findOrder, orderStatus } from "@/lib/builder/order-flow";
import { errorResponse, StoreError } from "@/lib/builder/server";

export const runtime = "nodejs";
// The buyer's order page asks for the steps and the courier. The key travels in a header here.
export async function GET(request: Request) {
  try {
    const site = new URL(request.url).searchParams.get("site") || "";
    const found = /^[a-z0-9]{1,40}$/.test(site) ? await findOrder(site, request.headers.get("x-order") || "") : null;
    if (!found) throw new StoreError("Order not found.", 404);
    return Response.json(orderStatus(found), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
