import { z } from "zod";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { gatBase, gatEnabled, importImage, widgetToken } from "@/lib/builder/gat/server";
import { fittingActions, photoHistory } from "@/lib/builder/gat/fit";
import { setMainImage } from "@/lib/builder/products/store";
export const runtime = "nodejs";
export const maxDuration = 120;
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// AI photos (Generate Any Tool).
// GET                → { enabled, api }
// GET ?view=token    → { token, expiresAt }  1-hour widget token (the secret key never leaves the server)
// GET ?view=fit&category=&name=  the actions that suit a product photo (gat/fit.ts)
// GET ?view=history  everything generated for the website
// POST {action:"import", url, name, productId?}  copy a finished image into the media library;
//      with productId it also becomes the product's main photo (bulk "apply all").
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const enabled = gatEnabled(site.key);
    const query = new URL(request.url).searchParams;
    const view = query.get("view");
    if ((view === "fit" || view === "history") && !enabled) throw new StoreError("AI photos are not connected for this website.", 404);
    if (view === "fit")
      return json({
        actions: await fittingActions(site.id, site.key, identity, query.get("place") === "page" ? "page" : "product", {
          category: (query.get("category") || "").slice(0, 80),
          name: (query.get("name") || "").slice(0, 200),
        }),
      });
    if (view === "history") return json({ jobs: await photoHistory(site.key, identity) });
    if (view === "token") return json(await widgetToken(site.key, identity));
    return json({ enabled, api: enabled ? gatBase() : "" });
  } catch (e) {
    return errorResponse(e);
  }
}

const input = z.object({
  action: z.literal("import"),
  url: z.string().url().max(2000),
  name: z.string().max(200).default(""),
  productId: z.string().min(1).max(40).optional(),
});

export async function POST(request: Request) {
  try {
    const { site } = await authorizeSite(request);
    if (!gatEnabled(site.key)) throw new StoreError("AI photos are not connected for this website.", 404);
    const body = input.safeParse(await readJson(request, 16 * 1024));
    if (!body.success) throw new StoreError(body.error.issues[0]?.message || "Invalid request.");
    const asset = await importImage(site.id, body.data.url, body.data.name);
    const product = body.data.productId ? await setMainImage(site.id, body.data.productId, asset.url) : undefined;
    return json({ asset, product });
  } catch (e) {
    return errorResponse(e);
  }
}
