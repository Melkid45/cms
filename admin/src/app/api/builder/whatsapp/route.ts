import { z } from "zod";
import { orderLinkBase, readFlow } from "@/lib/builder/order-flow";
import { readPublicProject } from "@/lib/builder/products/public";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { connectWhatsApp, disconnectWhatsApp, ID_PATTERN, shopOf, WA_TOKEN_PATTERN, whatsappStatus } from "@/lib/builder/whatsapp";

export const runtime = "nodejs";
// WhatsApp number of the selected shop. Super admin and the website's client, like the orders.
// The token is write-only.
async function access(request: Request) {
  const { site, identity } = await authorizeSite(request);
  if (identity.role === "designer") throw new StoreError("Orders are managed by the shop owner.", 403);
  const link = (await readFlow(site.id)).on ? await orderLinkBase(site, request.headers) : "";
  return { site, shop: shopOf(site.id, await readPublicProject(site.id, site.key), link) };
}
const reply = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "no-store" } });
const tries = new Map<string, number[]>();
const input = z
  .object({
    phoneId: z.string().trim().regex(ID_PATTERN, "Phone number ID: digits only."),
    businessId: z.string().trim().regex(ID_PATTERN, "WhatsApp Business Account ID: digits only."),
    token: z.string().trim().regex(WA_TOKEN_PATTERN, "This does not look like an access token from Meta."),
    pin: z.union([z.literal(""), z.string().trim().regex(/^\d{6}$/, "PIN: six digits.")]).optional(),
  })
  .strict();

export async function GET(request: Request) {
  try {
    return reply(await whatsappStatus((await access(request)).shop));
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PUT(request: Request) {
  try {
    const { site, shop } = await access(request);
    const parsed = input.safeParse(await readJson(request, 4000));
    if (!parsed.success) throw new StoreError(parsed.error.issues[0]?.message || "Check the fields.");
    const now = Date.now(), recent = (tries.get(site.id) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 5) throw new StoreError("Too many tries. Wait a minute.", 429);
    tries.set(site.id, [...recent, now]);
    await connectWhatsApp(shop, parsed.data);
    return reply(await whatsappStatus(shop));
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request) {
  try {
    const { site, shop } = await access(request);
    await disconnectWhatsApp(site.id);
    return reply(await whatsappStatus(shop));
  } catch (error) {
    return errorResponse(error);
  }
}
