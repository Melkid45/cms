import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { deliveryInput, readDelivery, saveDelivery } from "@/lib/builder/shop-delivery";

// Delivery zones and prices of the selected shop: super admin and the website's client.
async function access(request: Request) {
  const found = await authorizeSite(request);
  if (found.identity.role === "designer") throw new StoreError("Delivery prices are managed by the shop owner.", 403);
  return found;
}
export async function GET(request: Request) {
  try {
    const { site } = await access(request);
    return Response.json({ delivery: await readDelivery(site.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PUT(request: Request) {
  try {
    const { site, identity } = await access(request);
    const parsed = deliveryInput.safeParse(await readJson(request, 200000));
    if (!parsed.success) throw new StoreError(parsed.error.issues[0]?.message || "Check the delivery settings.");
    return Response.json({ delivery: await saveDelivery(site.id, parsed.data, identity.role === "client") });
  } catch (error) {
    return errorResponse(error);
  }
}
