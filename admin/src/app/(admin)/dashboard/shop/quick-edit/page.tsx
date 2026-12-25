"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, MoreHorizontal, Plus, Settings2, Sparkles, Upload } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { useAccess } from "@/components/admin/access-context";
import { AdminPanel, iconButton, SearchField } from "@/components/admin/admin-panel";
import { CatalogImport } from "@/components/admin/catalog/catalog-import";
import { CatalogSettingsPanel } from "@/components/admin/catalog/catalog-settings";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { field } from "@/components/admin/catalog/fields";
import { ProductRow } from "@/components/admin/catalog/product-row";
import { catalogFetch, useCatalog } from "@/components/admin/catalog/use-catalog";
import { AiPhotoDialog, useAiPhotos, widgetProduct } from "@/components/admin/catalog/ai-photos";
import { productName, STOCK, STOCK_LABELS, type Product, type Stock } from "@/lib/builder/products/shared";

// Products of the selected website. A product opens and changes right in the list (product-row.tsx);
// the website's product pages, catalogue grid and cards follow on the next page load.
type Panel = "" | "import" | "settings" | "ai";
export default function CatalogPage() {
  const { canDesign } = useAccess();
  const { data, setData, error, setError, reload } = useCatalog();
  const aiApi = useAiPhotos();
  // Snapshot of the products when the panel opens: applied photos update the list, not the widget.
  const [aiProducts, setAiProducts] = useState<ReturnType<typeof widgetProduct>[]>([]);
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [stock, setStock] = useState<Stock | "hidden" | "">(""),
    [panel, setPanel] = useState<Panel>(""),
    [open, setOpen] = useState(""),
    [busy, setBusy] = useState("");
  const locale = data?.locales[0] || "en";
  const products = data?.catalog.products;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products || []).filter(
      (p) =>
        (!category || p.category === category) &&
        (!stock || (stock === "hidden" ? p.hidden : p.stock === stock)) &&
        (!q ||
          p.sku.toLowerCase().includes(q) ||
          Object.values(p.text).some((t) => t && (t.name.toLowerCase().includes(q) || t.slug.includes(q)))),
    );
  }, [products, query, category, stock]);
  const categories = [...new Set([...(data?.catalog.settings.categories || []), ...(products || []).map((p) => p.category)].filter(Boolean))];
  const replace = (next: Product) =>
    setData((d) => d && { ...d, catalog: { ...d.catalog, products: d.catalog.products.map((p) => (p.id === next.id ? next : p)) } });
  async function patch(product: Product, change: Pick<Product, "hidden">) {
    setBusy(product.id);
    setError("");
    try {
      replace(await catalogFetch<Product>("/api/builder/catalog", { method: "PATCH", body: JSON.stringify({ id: product.id, revision: product.revision, ...change }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  }
  async function remove(product: Product) {
    if (!confirm(`Delete "${productName(product, locale)}"? Its pages stop being public and its cards disappear.`)) return;
    setBusy(product.id);
    try {
      await catalogFetch("/api/builder/catalog", { method: "DELETE", body: JSON.stringify({ ids: [product.id] }) });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    } finally {
      setBusy("");
    }
  }
  return (
    <AdminPanel
      title="Catalog"
      toolbar={
        <>
          <SearchField label="Find a product" placeholder="Name or code" value={query} onChange={setQuery} />
          <select aria-label="Category" className={cn(field, "w-40")} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select aria-label="Stock" className={cn(field, "w-36")} value={stock} onChange={(e) => setStock(e.target.value as Stock | "hidden" | "")}>
            <option value="">Any stock</option>
            {STOCK.map((s) => (
              <option key={s} value={s}>
                {STOCK_LABELS[s]}
              </option>
            ))}
            <option value="hidden">Hidden</option>
          </select>
          {aiApi && (
            <button
              type="button"
              className={cn(iconButton, "flex w-auto items-center gap-2 px-4 text-sm font-medium")}
              onClick={() => {
                setAiProducts(shown.slice(0, 200).map((p) => widgetProduct(p, locale)));
                setPanel(panel === "ai" ? "" : "ai");
              }}
            >
              <Sparkles className="size-4" />
              AI photos
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="More actions" className={iconButton}>
              <MoreHorizontal className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => setPanel(panel === "import" ? "" : "import")}>
                <Upload /> Import from a file
              </DropdownMenuItem>
              {/* The site id is known only in the browser: the address is built on click. */}
              <DropdownMenuItem onClick={() => location.assign(withSite("/api/builder/catalog/export"))}>
                <Download /> Export to a file
              </DropdownMenuItem>
              {canDesign && (
                <DropdownMenuItem onClick={() => setPanel(panel === "settings" ? "" : "settings")}>
                  <Settings2 /> Catalogue settings
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Link href="/dashboard/shop/products/new" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#15171c] px-[18px] text-sm font-medium text-white hover:bg-black">
            <Plus className="size-4" />
            Add
          </Link>
        </>
      }
    >
      {data && aiApi && panel === "ai" && (
        <AiPhotoDialog title={`AI photos for ${aiProducts.length} products`} api={aiApi} products={aiProducts} onProduct={replace} onClose={() => setPanel("")} />
      )}
      {data && panel === "import" && (
        <CatalogImport
          onDone={() => {
            void reload();
          }}
          onClose={() => setPanel("")}
        />
      )}
      {data && panel === "settings" && (
        <CatalogSettingsPanel
          data={data}
          onSaved={(settings) => {
            setData((d) => d && { ...d, catalog: { ...d.catalog, settings } });
            setPanel("");
          }}
          onClose={() => setPanel("")}
        />
      )}
      {error && (
        <p role="alert" className="mb-4 text-red-600">
          {error}
        </p>
      )}
      <div>
        {data && (
          <ul>
            {shown.map((p) => (
              <ProductRow
                key={p.id}
                product={p}
                data={data}
                locale={locale}
                open={open === p.id}
                busy={busy === p.id}
                aiApi={aiApi}
                onToggle={() => setOpen(open === p.id ? "" : p.id)}
                onSaved={replace}
                onHide={() => void patch(p, { hidden: !p.hidden })}
                onDelete={() => void remove(p)}
              />
            ))}
          </ul>
        )}
        {data && !shown.length && (
          <p className="p-12 text-center text-sm text-neutral-500">
            {products?.length ? "No products match." : "No products yet. Add one or import a CSV/XLSX file."}
          </p>
        )}
        {!data && !error && <p className="p-6 text-sm text-neutral-500">Loading…</p>}
      </div>
    </AdminPanel>
  );
}
