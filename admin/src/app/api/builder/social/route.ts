import { z } from "zod";
import { errorResponse, readJson, readProject, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { aiStatus } from "@/lib/builder/ai";
import { packActive } from "@/lib/builder/packs";
import { siteLanguages } from "@/lib/builder/i18n";
import { primaryDomain } from "@/lib/builder/domains/store";
import { connectionStatus } from "@/lib/builder/social/accounts";
import { readCatalog } from "@/lib/builder/products/store";
import { sourceOptions } from "@/lib/builder/social/sources";
import { publishNetwork } from "@/lib/builder/social/publish";
import { removeRenders } from "@/lib/builder/social/render";
import {
  createPost,
  listPosts,
  newPostInput,
  postAction,
  postCommand,
  postUpdate,
  updatePost,
} from "@/lib/builder/social/store";
import { suggestHashtags, type PostFields } from "@/lib/builder/social/shared";

export const runtime = "nodejs";
// Social posts of the selected website (?site=). Every account with access to the
// website (owner, designer, client) may create, edit and mark posts; publishing through
// a network needs an account the owner connected (Settings → Social accounts).

export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const project = await readProject(site.id);
    const [posts, connections, ai, autopost] = await Promise.all([
      listPosts(site.id),
      connectionStatus(site.id),
      aiStatus(),
      packActive(site.id, "autopost"),
    ]);
    const languages = siteLanguages(project);
    const goods = new Set((await readCatalog(site.id)).products.flatMap((p) => Object.values(p.pages)));
    return Response.json(
      {
        posts,
        autopost: identity.role !== "client" || autopost,
        sources: sourceOptions(project, site.key, await primaryDomain(site.id)).map((s) => ({
          ...s,
          goods: s.source.kind === "page" && goods.has(s.source.pageId || ""),
        })),
        connections,
        languages: languages?.enabled ?? [project.pages[0]?.locale || "en"],
        defaultLanguage: languages?.default ?? project.pages[0]?.locale ?? "en",
        brand: project.brand.name,
        ai: { enabled: ai.enabled, model: ai.model, spent: ai.spent, cap: ai.cap },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

const createInput = z
  .object({
    sourceKey: z.string().max(400).optional(),
    locale: z.enum(["lv", "ru", "en", "de"]).optional(),
    name: z.string().max(200).optional(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const { identity, site } = await authorizeSite(request);
    const parsed = createInput.safeParse(await readJson(request, 4000));
    if (!parsed.success) throw new StoreError("Invalid post.");
    const project = await readProject(site.id);
    const fallbackLocale =
      parsed.data.locale || siteLanguages(project)?.default || project.pages[0]?.locale || "en";
    let input: z.infer<typeof newPostInput>;
    if (parsed.data.sourceKey) {
      // The server reads the content itself; the browser only names the source.
      const option = sourceOptions(project, site.key, await primaryDomain(site.id)).find(
        (o) => o.key === parsed.data.sourceKey,
      );
      if (!option) throw new StoreError("This page or card no longer exists.", 404);
      input = {
        name: parsed.data.name,
        source: option.source,
        sourceLocale: option.locale as "lv",
        languages: [option.locale as "lv"],
        fields: { ...option.translations, [option.locale]: option.fields } as Record<"lv", PostFields>,
        // The card/page image is the cover; more can be added in the editor.
        images: [option.image],
      };
    } else {
      input = {
        name: parsed.data.name || "New post",
        source: { kind: "free", label: "Free post" },
        sourceLocale: fallbackLocale as "lv",
        fields: {
          [fallbackLocale]: { title: "", description: "", price: "", link: "" },
        } as Record<"lv", PostFields>,
        images: [],
      };
    }
    const checked = newPostInput.safeParse(input);
    if (!checked.success)
      throw new StoreError(checked.error.issues[0]?.message || "Invalid post.");
    const title = checked.data.fields[checked.data.sourceLocale]?.title || "";
    return Response.json(
      await createPost(identity, site.id, checked.data, suggestHashtags(project.brand.name, title)),
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { identity, site } = await authorizeSite(request);
    const body = await readJson(request, 200000);
    if (body && typeof body === "object" && "action" in body) {
      const parsed = postAction.safeParse(body);
      if (!parsed.success)
        throw new StoreError(parsed.error.issues[0]?.message || "Invalid action.");
      const planned = parsed.data.action === "publish" || (parsed.data.action === "schedule" && !!parsed.data.at);
      if (planned && identity.role === "client" && !(await packActive(site.id, "autopost")))
        throw new StoreError("Scheduling and automatic publishing are part of Autoposting (see Plans).", 402);
      if (parsed.data.action === "publish")
        return Response.json(
          await publishNetwork(
            site.id,
            parsed.data.id,
            parsed.data.network,
            identity.name || identity.email || "Owner",
          ),
        );
      const result = await postCommand(identity, site.id, parsed.data);
      if ("deleted" in result) await removeRenders(site.id, result.renders);
      return Response.json(result);
    }
    const parsed = postUpdate.safeParse(body);
    if (!parsed.success)
      throw new StoreError(parsed.error.issues[0]?.message || "Invalid post.");
    return Response.json(await updatePost(identity, site.id, parsed.data));
  } catch (error) {
    return errorResponse(error);
  }
}
