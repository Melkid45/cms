import { after } from "next/server";
import { z } from "zod";
import { errorResponse, readJson, readProject, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { canDesign } from "@/lib/builder/access";
import { checkWebsite } from "@/lib/builder/seo/website-check";
import { seoLevel } from "@/lib/builder/seo/pack";
import { packDoneForClient, readPacks } from "@/lib/builder/packs";
import { seoProgress } from "@/lib/builder/seo/progress";
import { addKeyword, analyse, approve, deepWork, draftPage, moveAddress, readPlan, releasePage, rework, setStatus } from "@/lib/builder/seo/plan";
export const runtime = "nodejs";
export const maxDuration = 300;
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// SEO Pro plan (BUILDER.md → SEO Pro): every account with access to the website; changes need the pack.
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const [level, plan, project, full, packs] = await Promise.all([
      seoLevel(site.id),
      readPlan(site.id),
      readProject(site.id),
      packDoneForClient(site.id, "seo-pack"),
      readPacks(),
    ]);
    return json({
      level,
      pack: !!level,
      // Our team does everything: the client only watches.
      watching: full && identity.role === "client",
      plan,
      paused: level !== "pro" && packs.sitePacks.some((p) => p.siteId === site.id && p.packId === "seo-pack"),
      check: checkWebsite(project, site.key),
      progress: level ? await seoProgress(site.id, site.key, plan) : undefined,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("analyse") }).strict(),
  z.object({ action: z.literal("status"), ids: z.array(z.string().max(80)).min(1).max(200), status: z.enum(["pending", "yes", "no"]) }).strict(),
  z.object({ action: z.literal("add"), locale: z.string().regex(/^[a-z]{2}$/), phrase: z.string().trim().min(3).max(80) }).strict(),
  z.object({ action: z.literal("comment"), id: z.string().max(80), comment: z.string().trim().min(2).max(400) }).strict(),
  z.object({ action: z.literal("approve") }).strict(),
  z.object({ action: z.enum(["write", "publish"]), index: z.number().int().min(0).max(200) }).strict(),
  z.object({ action: z.literal("address"), pageId: z.string().max(100) }).strict(),
]);
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = input.safeParse(await readJson(request, 20000));
    if (!body.success) throw new StoreError("Check the entry and try again.");
    if (!(await seoLevel(site.id))) throw new StoreError("Keyword planning is part of SEO Basic and SEO Pro.", 402);
    if (identity.role === "client" && (await packDoneForClient(site.id, "seo-pack")))
      throw new StoreError("Our team is doing this for you.", 403);
    const data = body.data;
    if (data.action === "write" || data.action === "publish" || data.action === "address") {
      if (!canDesign(identity)) throw new StoreError("Only our team can do this.", 403);
      if (data.action === "address") return json({ plan: await moveAddress(site.id, site.key, data.pageId) });
      return json({ plan: await (data.action === "write" ? draftPage : releasePage)(site.id, data.index) });
    }
    if (data.action === "analyse") return json({ plan: await analyse(site.id, canDesign(identity)) });
    if (data.action === "status") return json({ plan: await setStatus(site.id, data.ids, data.status) });
    if (data.action === "add") return json({ plan: await addKeyword(site.id, data.locale, data.phrase) });
    if (data.action === "comment") return json({ plan: await rework(site.id, data.id, data.comment) });
    const plan = await approve(site.id, identity.name || identity.email);
    after(() => deepWork(site.id, site.key).catch(() => {}));
    return json({ plan });
  } catch (e) {
    return errorResponse(e);
  }
}
