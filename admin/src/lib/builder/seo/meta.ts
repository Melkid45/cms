import "server-only";
import { pageHref } from "../i18n";
import { readSiteProject } from "../products/public";
import { readProject, StoreError } from "../server";
import type { CmsPage } from "../types";
import { savePages } from "./assistant";
import { alignProductSeo, productSeoFromPages } from "./product-seo";
import { afterPublish } from "./publish";
// Title and description in Google of every page, edited by the client. Part of every website, no package.
const locked = (page: CmsPage, client: boolean) => client && (page.clientAccess?.edit === false || page.clientAccess?.publish === false);
export async function listMeta(siteId: string, siteKey: string, client: boolean) {
  const [shown, stored] = await Promise.all([readSiteProject(siteId, siteKey), readProject(siteId)]);
  // Pages the catalogue builds itself have no stored page: their texts are edited in Catalog.
  const own = new Map(stored.pages.map((p) => [p.id, p]));
  return shown.pages
    .filter((p) => !p.deletedAt && p.published && own.get(p.id)?.published)
    .map((p) => ({
      id: p.id,
      name: p.published!.title,
      locale: p.locale,
      href: pageHref(shown, siteKey, p.published!),
      title: p.published!.seo.title,
      description: p.published!.seo.description,
      hidden: p.published!.seo.noindex,
      locked: locked(own.get(p.id)!, client),
    }));
}
export async function saveMeta(siteId: string, input: { pageId: string; title: string; description: string }, client: boolean) {
  await alignProductSeo(siteId);
  const project = await readProject(siteId);
  const page = project.pages.find((p) => p.id === input.pageId && !p.deletedAt && p.published);
  if (!page) throw new StoreError("This page no longer exists.", 404);
  if (locked(page, client)) throw new StoreError("This page is managed by your administrator.", 403);
  const old = structuredClone(page);
  // Only these two texts go live; other unpublished edits of the page stay a draft.
  for (const seo of [page.seo, page.published!.seo]) Object.assign(seo, { title: input.title, description: input.description });
  await savePages(siteId, project, new Map([[page.id, old]]), true);
  await productSeoFromPages(siteId, project, [page.id]);
  void afterPublish(siteId, page.id);
}
