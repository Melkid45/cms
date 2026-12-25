import "server-only";
import type { Locale } from "../i18n";
import { formatPrice, type Product } from "../products/shared";
import { readCatalog, setProductSeo } from "../products/store";
import { readProject, writeProject } from "../server";
import type { Project } from "../types";
// The public title and description of a product page come from the catalogue (products/apply.ts),
// not from the stored page. The SEO tools work on pages, so both are kept equal here.
const owner = (products: Product[], pageId: string) => {
  for (const product of products)
    for (const [locale, id] of Object.entries(product.pages)) if (id === pageId) return { product, locale: locale as Locale };
};
// Before new texts are proposed: the stored pages get what visitors really see.
export async function alignProductSeo(siteId: string) {
  const [project, catalog] = await Promise.all([readProject(siteId), readCatalog(siteId)]);
  if (!catalog.products.length) return;
  let changed = false;
  for (const page of project.pages) {
    const found = !page.deletedAt && owner(catalog.products, page.id);
    const text = found && found.product.text[found.locale];
    if (!found || !text) continue;
    const title = text.seoTitle || text.name;
    const description = (text.seoDescription || text.summary).replaceAll("{price}", formatPrice(found.product.price, catalog.settings.priceFormat));
    for (const seo of [page.seo, page.published?.seo])
      if (seo && (seo.title !== title || seo.description !== description)) {
        Object.assign(seo, { title, description });
        changed = true;
      }
  }
  if (changed) await writeProject(project, undefined, "super-admin", { siteId, restore: true });
}
// After texts of these pages were published.
export async function productSeoFromPages(siteId: string, project: Project, pageIds: string[]) {
  const catalog = await readCatalog(siteId);
  const items = pageIds.flatMap((id) => {
    const found = owner(catalog.products, id);
    const seo = project.pages.find((p) => p.id === id)?.published?.seo;
    if (!found || !seo) return [];
    const price = formatPrice(found.product.price, catalog.settings.priceFormat);
    // The price stays live in the text.
    return [{ id: found.product.id, locale: found.locale, title: seo.title, description: seo.description.replaceAll(price, "{price}") }];
  });
  if (items.length) await setProductSeo(siteId, items);
}
