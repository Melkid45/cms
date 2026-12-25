import { z } from "zod";
import { definition } from "@/lib/builder/catalog";
import { fieldEditable } from "@/lib/builder/section-info";
import { errorResponse, readJson, readProject, StoreError, writeProject } from "@/lib/builder/server";
import { sharedBlocks, withSharedBlock } from "@/lib/builder/shared-blocks";
import { authorizeSite } from "@/lib/builder/sites";
export const runtime = "nodejs";

// Settings → On every page: one block that repeats on all pages of a language (shared-blocks.ts).
// Only the block's own fields that the client may edit are taken; the change is live at once.
const input = z.object({
  locale: z.string().max(5),
  variant: z.string().max(60),
  values: z.record(z.string().max(60), z.string().max(20000)),
});
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = input.safeParse(await readJson(request, 256 * 1024));
    if (!body.success) throw new StoreError(body.error.issues[0]?.message || "Invalid request.");
    const { locale, variant, values } = body.data;
    const project = await readProject(site.id);
    const block = sharedBlocks(project, locale).find((s) => s.variant === variant);
    const entry = block && definition(block.variant);
    if (!block || !entry) throw new StoreError("This block is not the same on every page any more. Reload the page.", 409);
    const next = { ...block.values };
    for (const field of entry.fields)
      if (values[field.key] !== undefined && fieldEditable(block, field)) next[field.key] = values[field.key];
    const pages = withSharedBlock(project, locale, block, { values: next, collections: block.collections });
    if (identity.role === "client") {
      for (const [index, page] of pages.entries()) {
        const before = project.pages[index];
        const changed = page.sections.filter((section, i) => section !== before.sections[i]);
        if (!changed.length) continue;
        if (before.clientAccess?.edit === false || before.clientAccess?.publish === false ||
          entry.fields.some((field) => next[field.key] !== block.values[field.key] &&
            changed.some((section) => !fieldEditable(section, field)))) {
          throw new StoreError("Your administrator manages this shared block.", 403);
        }
      }
    }
    await writeProject({ ...project, pages }, undefined, "super-admin", { siteId: site.id, restore: true });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
