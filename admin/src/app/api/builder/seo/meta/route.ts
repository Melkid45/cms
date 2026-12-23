import { z } from "zod";
import { listMeta, saveMeta } from "@/lib/builder/seo/meta";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
export const runtime = "nodejs";
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// Titles and descriptions in Google (BUILDER.md → SEO Basic and SEO Pro): every account with access.
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    return json({ pages: await listMeta(site.id, site.key, identity.role === "client") });
  } catch (e) {
    return errorResponse(e);
  }
}
const input = z.object({ pageId: z.string().min(1).max(100), title: z.string().trim().min(1).max(120), description: z.string().trim().max(320) }).strict();
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = input.safeParse(await readJson(request, 5000));
    if (!body.success) throw new StoreError("Write a title first.");
    await saveMeta(site.id, body.data, identity.role === "client");
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
