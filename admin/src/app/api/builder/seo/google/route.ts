import { z } from "zod";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { googleView, setProperty } from "@/lib/builder/seo/google";
import { seoLevel } from "@/lib/builder/seo/pack";
export const runtime = "nodejs";
export const maxDuration = 60;
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// Numbers from Google Search Console (BUILDER.md → Search Console).
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    if (!(await seoLevel(site.id))) throw new StoreError("This is part of SEO Basic and SEO Pro.", 402);
    return json(await googleView(site.id, identity.role === "super-admin"));
  } catch (e) {
    return errorResponse(e);
  }
}
const input = z.object({ property: z.string().min(1).max(300) }).strict();
// Super admin only: the list holds the properties of every client.
export async function POST(request: Request) {
  try {
    const { site } = await authorizeSite(request, true);
    const body = input.safeParse(await readJson(request, 2000));
    if (!body.success) throw new StoreError("Check the entry and try again.");
    await setProperty(site.id, body.data.property);
    return json(await googleView(site.id, true));
  } catch (e) {
    return errorResponse(e);
  }
}
