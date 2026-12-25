import { after } from "next/server";
import { deliveries, deliveryAction, runDelivery } from "@/lib/builder/deliveries";
import { tellBuyer } from "@/lib/builder/order-flow";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";

// The courier's screen: only orders to deliver and what this person delivered.
async function access(request: Request) {
  const found = await authorizeSite(request);
  if (found.identity.role === "designer") throw new StoreError("Orders are managed by the shop owner.", 403);
  return found;
}
export async function GET(request: Request) {
  try {
    const { site, identity } = await access(request);
    return Response.json(await deliveries(site, identity, request.headers), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const { site, identity } = await access(request);
    const parsed = deliveryAction.safeParse(await readJson(request, 40000));
    if (!parsed.success) throw new StoreError("Check the fields.");
    const { order, changed } = await runDelivery(site.id, identity, parsed.data);
    const headers = new Headers(request.headers);
    if (changed) after(() => tellBuyer(site, order, headers));
    return Response.json(parsed.data.action === "position" ? { ok: true } : await deliveries(site, identity, request.headers));
  } catch (error) {
    return errorResponse(error);
  }
}
