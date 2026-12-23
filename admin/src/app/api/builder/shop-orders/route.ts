import { z } from "zod";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { readCatalog } from "@/lib/builder/products/store";
import {
  deleteShopOrders,
  listShopOrders,
  SHOP_STATUSES,
  updateShopOrder,
  type ShopOrder,
} from "@/lib/builder/shop";

// Shop orders of the selected website. Read and status changes: super admin and the
// website's client (they run the shop); designers build the site but do not see customer
// data. Deleting: super admin only.
async function shopAccess(request: Request, ownerOnly = false) {
  const access = await authorizeSite(request, ownerOnly);
  if (access.identity.role === "designer")
    throw new StoreError("Shop orders are managed by the shop owner.", 403);
  return access;
}
// Adds photo and main parts of each ordered product: by its own page, else by its name
// (catalogue cards). A part the buyer chose as an option comes from the order, not from here.
async function withProducts(siteId: string, orders: ShopOrder[]) {
  const { products } = await readCatalog(siteId);
  const find = (item: ShopOrder["items"][number]) =>
    products.find((p) => Object.values(p.pages).includes(item.pageId)) ??
    products.find((p) => Object.values(p.text).some((t) => t.name === item.name));
  return orders.map((order) => ({
    ...order,
    items: order.items.map((item) => {
      const product = find(item);
      if (!product) return item;
      const text = product.text.en ?? product.text[order.locale as "lv"] ?? Object.values(product.text)[0];
      const chosen = new Set(item.options.length ? product.options.flatMap((o) => o.choices.flatMap((c) => Object.values(c.name))) : []);
      return { ...item, image: product.images[0], specs: (text?.topSpecs ?? []).filter((s) => s.value && !chosen.has(s.value)) };
    }),
  }));
}
export async function GET(request: Request) {
  try {
    const { site } = await shopAccess(request);
    return Response.json(await withProducts(site.id, await listShopOrders(site.id)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request) {
  try {
    const { site } = await shopAccess(request);
    const value = z
      .object({
        id: z.string().min(1).max(100),
        revision: z.number().int().nonnegative(),
        status: z.enum(SHOP_STATUSES).optional(),
        note: z.string().max(4000).optional(),
      })
      .strict()
      .safeParse(await readJson(request, 12000));
    if (
      !value.success ||
      (value.data.status === undefined && value.data.note === undefined)
    )
      throw new StoreError("Choose an order and a valid update.");
    const { id, ...patch } = value.data;
    const [order] = await withProducts(site.id, [await updateShopOrder(site.id, id, patch)]);
    return Response.json(order);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request) {
  try {
    const { site } = await shopAccess(request, true);
    const value = z
      .object({ ids: z.array(z.string().min(1).max(100)).min(1).max(500) })
      .strict()
      .safeParse(await readJson(request, 60000));
    if (!value.success) throw new StoreError("Choose orders to delete.");
    return Response.json(await deleteShopOrders(site.id, value.data.ids));
  } catch (error) {
    return errorResponse(error);
  }
}
