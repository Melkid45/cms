"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronDown, ExternalLink, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useAccess } from "@/components/admin/access-context";
import { AdminPanel, Segmented, subPanel } from "@/components/admin/admin-panel";
import { MediaPicker } from "@/components/builder/media-picker";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import { cn } from "@/lib/utils";
import {
  emptyText,
  LIMITS,
  productName,
  slugify,
  STOCK,
  STOCK_LABELS,
  type Product,
  type ProductOption,
  type ProductText,
  type Spec,
  type Stock,
} from "@/lib/builder/products/shared";
import { area, Field, field, PhotoTiles } from "./fields";
import { catalogFetch, productHref, useCatalog } from "./use-catalog";
import { AiPhotoDialog, useAiPhotos, widgetProduct } from "./ai-photos";

type Texts = Record<string, ProductText>;
interface Draft {
  sku: string;
  category: string;
  price: string;
  oldPrice: string;
  stock: Stock;
  qty: string;
  images: string[];
  hidden: boolean;
  filters: Record<string, string>;
  options: ProductOption[];
  text: Texts;
  pages: Record<string, string>;
}
const toDraft = (p: Product | undefined, locales: string[]): Draft => ({
  sku: p?.sku ?? "",
  category: p?.category ?? "",
  price: p ? String(p.price) : "",
  oldPrice: p?.oldPrice == null ? "" : String(p.oldPrice),
  stock: p?.stock ?? "in_stock",
  qty: p?.qty == null ? "" : String(p.qty),
  images: p?.images ?? [],
  hidden: p?.hidden ?? false,
  filters: p?.filters ?? {},
  options: p?.options ?? [],
  text: Object.fromEntries(locales.map((l) => [l, { ...emptyText(), ...p?.text[l as keyof Product["text"]] }])),
  pages: { ...(p?.pages as Record<string, string>) },
});
// A folded part for the things that are changed rarely.
function Fold({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <details className={cn(subPanel, "group")}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{title}</span>
          <span className="block text-sm text-neutral-500">{hint}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-neutral-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}
const white = "bg-[#fff]!";
const remover = "grid size-11 shrink-0 place-items-center rounded-xl text-neutral-500 hover:bg-[#efefef] hover:text-black";
function SpecRows({ title, hint, rows, max, onChange }: { title: string; hint: string; rows: Spec[]; max: number; onChange: (rows: Spec[]) => void }) {
  const list = rows.length ? rows : [{ key: "", value: "" }];
  return (
    <div className="min-w-0">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mb-3 text-sm text-neutral-500">{hint}</p>
      {list.map((row, i) => (
        <div key={i} className="mb-2 flex gap-2">
          <input aria-label={`${title} ${i + 1} label`} placeholder="Label" className={cn(field, "w-2/5")} value={row.key} onChange={(e) => onChange(list.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))} />
          <input aria-label={`${title} ${i + 1} value`} placeholder="Value" className={cn(field, "min-w-0 flex-1")} value={row.value} onChange={(e) => onChange(list.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))} />
          <button type="button" className={remover} aria-label={`Remove row ${i + 1}`} title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}>
            <X className="size-4" />
          </button>
        </div>
      ))}
      {list.length < max && (
        <Button variant="ghost" className="h-10" onClick={() => onChange([...list, { key: "", value: "" }])}>
          <Plus />
          Add a row
        </Button>
      )}
    </div>
  );
}
export function ProductForm({ id }: { id: string }) {
  const router = useRouter();
  const { canDesign } = useAccess();
  const { data, error: loadError, reload } = useCatalog();
  const aiApi = useAiPhotos();
  const product = data?.catalog.products.find((p) => p.id === id);
  const [draft, setDraft] = useState<Draft | null>(null),
    [lang, setLang] = useState(""),
    [touched, setTouched] = useState<Record<string, boolean>>({}),
    [ai, setAi] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  const isNew = id === "new";
  useEffect(() => {
    if (!data || draft) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- form starts from the loaded product
    setDraft(toDraft(product, data.locales));
    setLang(data.locales[0]);
  }, [data, product, draft]);
  if (loadError) return <p className="text-red-600">{loadError}</p>;
  if (!data || !draft) return <p>Loading…</p>;
  if (!isNew && !product)
    return (
      <p>
        Product not found. <Link href="/dashboard/catalog" className="underline">Back to the catalogue</Link>
      </p>
    );
  const t = draft.text[lang];
  const setText = (patch: Partial<ProductText>) => setDraft({ ...draft, text: { ...draft.text, [lang]: { ...t, ...patch } } });
  const filters = data.catalog.settings.filters;
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const text = Object.fromEntries(
        Object.entries(draft.text).filter(([, x]) => x.name.trim() || x.slug.trim() || x.summary.trim()),
      );
      const body = {
        sku: draft.sku,
        category: draft.category,
        price: Number(draft.price.replace(",", ".")),
        oldPrice: draft.oldPrice.trim() ? Number(draft.oldPrice.replace(",", ".")) : null,
        stock: draft.stock,
        qty: draft.qty.trim() ? Math.round(Number(draft.qty)) : null,
        images: draft.images.filter(Boolean),
        hidden: draft.hidden,
        filters: Object.fromEntries(Object.entries(draft.filters).filter(([k, v]) => v.trim() && filters.some((f) => f.key === k))),
        options: draft.options,
        text,
        pages: Object.fromEntries(Object.entries(draft.pages).filter(([, v]) => v)),
      };
      if (!draft.price.trim() || !Number.isFinite(body.price)) throw new Error("Enter the price.");
      const result = isNew
        ? await catalogFetch<Product>("/api/builder/catalog", { method: "POST", body: JSON.stringify(body) })
        : await catalogFetch<Product>("/api/builder/catalog", { method: "PUT", body: JSON.stringify({ id, revision: product!.revision, product: body }) });
      if (isNew) {
        router.replace(`/dashboard/catalog/${result.id}`);
        return;
      }
      await reload();
      setDraft(null);
      setSaved("Saved. The website shows the changes now.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!product || !confirm(`Delete "${productName(product, data!.locales[0])}"? Its pages stop being public and its cards disappear.`)) return;
    setBusy(true);
    try {
      await catalogFetch("/api/builder/catalog", { method: "DELETE", body: JSON.stringify({ ids: [product.id] }) });
      router.push("/dashboard/catalog");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
      setBusy(false);
    }
  }
  const option = (g: number, patch: Partial<ProductOption>) =>
    setDraft({ ...draft, options: draft.options.map((o, i) => (i === g ? { ...o, ...patch } : o)) });
  const links = isNew || product!.hidden ? [] : data.locales.flatMap((l) => productHref(data, product!, l) || []);
  const saveButton = (
    <Button className="h-11 px-6" disabled={busy} onClick={() => void save()}>
      {busy ? "Saving…" : isNew ? "Create product" : "Save"}
    </Button>
  );
  const messages = (
    <>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-emerald-700">
          {saved}
        </p>
      )}
    </>
  );
  return (
    <AdminPanel
      title={isNew ? "New product" : productName(product!, data.locales[0])}
      toolbar={
        <>
          <Link href="/dashboard/catalog" aria-label="Back to the catalogue" title="Back to the catalogue" className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f5f5f5] hover:bg-[#efefef]">
            <ArrowLeft className="size-5" />
          </Link>
          <p className="min-w-0 flex-1 basis-40 truncate text-lg font-semibold">{isNew ? "New product" : productName(product!, data.locales[0])}</p>
          {links[0] && (
            <a href={links[data.locales.indexOf(lang)] || links[0]} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#f5f5f5] px-4 text-sm font-medium hover:bg-[#efefef]">
              <ExternalLink className="size-4" />
              Open on the website
            </a>
          )}
          {!isNew && (
            <button type="button" aria-label="Delete the product" title="Delete the product" disabled={busy} onClick={() => void remove()} className="grid size-11 place-items-center rounded-xl bg-[#f5f5f5] text-neutral-600 hover:bg-[#efefef] hover:text-red-600">
              <Trash2 className="size-4" />
            </button>
          )}
          {saveButton}
        </>
      }
    >
      <div className="space-y-8">
        {(error || saved) && <div>{messages}</div>}
        <section>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Field label="Price, €">
              <input inputMode="decimal" className={field} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />
            </Field>
            <Field label="Old price, €">
              <input inputMode="decimal" placeholder="No discount" className={field} value={draft.oldPrice} onChange={(e) => setDraft({ ...draft, oldPrice: e.target.value })} />
            </Field>
            <Field label="Stock">
              <select className={field} value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: e.target.value as Stock })}>
                {STOCK.map((s) => (
                  <option key={s} value={s}>
                    {STOCK_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantity">
              <input inputMode="numeric" placeholder="Not counted" className={field} value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} />
            </Field>
            <Field label="Product code">
              <input className={field} value={draft.sku} onChange={(e) => setDraft({ ...draft, sku: e.target.value })} />
            </Field>
            <Field label="Category">
              <input list="p-categories" className={field} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
              <datalist id="p-categories">
                {data.catalog.settings.categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            {filters.map((f) => (
              <Field key={f.key} label={`${f.label || f.key} in the filter`}>
                <input className={field} value={draft.filters[f.key] || ""} onChange={(e) => setDraft({ ...draft, filters: { ...draft.filters, [f.key]: e.target.value } })} />
              </Field>
            ))}
            <label className="flex h-11 items-center gap-3 self-end text-base">
              <Switch checked={!draft.hidden} onCheckedChange={(checked) => setDraft({ ...draft, hidden: !checked })} />
              On the website
            </label>
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-base font-semibold">Photos</h2>
          <PhotoTiles images={draft.images} onChange={(images) => setDraft({ ...draft, images })} />
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            {draft.images.length < LIMITS.images && (
              <MediaPicker
                key={draft.images.length}
                value=""
                label="Add photo"
                onChange={(next) => next && setDraft({ ...draft, images: [...draft.images.filter((u) => u !== next), next] })}
              />
            )}
            {aiApi && product && (
              <Button variant="outline" className="h-10 px-4" onClick={() => setAi(true)}>
                <Sparkles />
                Create a photo with AI
              </Button>
            )}
          </div>
          {ai && aiApi && product && (
            <AiPhotoDialog
              api={aiApi}
              product={widgetProduct(product, data.locales[0])}
              onClose={() => setAi(false)}
              onApplied={(asset) => {
                setDraft((d) => d && { ...d, images: [asset.url, ...d.images.filter((u) => u !== asset.url)].slice(0, LIMITS.images) });
                setSaved("The AI photo is now the main photo. Save the product to publish it.");
                setAi(false);
              }}
            />
          )}
        </section>

        {data.locales.length > 1 && (
          <Segmented
            className="w-full sm:w-fit"
            active={lang}
            onSelect={setLang}
            items={data.locales.map((l) => [l, `${LOCALE_NAMES[l as keyof typeof LOCALE_NAMES] ?? l.toUpperCase()}${draft.text[l]?.name ? "" : " (empty)"}`] as const)}
          />
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <input className={field} value={t.name} onChange={(e) => setText({ name: e.target.value, ...(isNew && !touched[lang] ? { slug: slugify(e.target.value) } : {}) })} />
          </Field>
          <Field label="Line next to the price">
            <input className={field} value={t.priceNote} onChange={(e) => setText({ priceNote: e.target.value })} />
          </Field>
          <Field label="Line above the name">
            <input className={field} value={t.subtitle} onChange={(e) => setText({ subtitle: e.target.value })} />
          </Field>
          <Field label="Badge on the card">
            <input className={field} placeholder="For example, Top" value={t.badge} onChange={(e) => setText({ badge: e.target.value })} />
          </Field>
          <Field label="Short text under the name" className="sm:col-span-2">
            <textarea rows={2} className={area} value={t.summary} onChange={(e) => setText({ summary: e.target.value })} />
          </Field>
        </section>

        <section className="grid gap-8 lg:grid-cols-2">
          <SpecRows title="Key facts" hint="Next to the photo on the product page" rows={t.topSpecs} max={LIMITS.topSpecs} onChange={(rows) => setText({ topSpecs: rows })} />
          <SpecRows title="Card facts" hint="On product cards in lists" rows={t.cardSpecs} max={LIMITS.cardSpecs} onChange={(rows) => setText({ cardSpecs: rows })} />
          <div className="lg:col-span-2">
            <SpecRows title="Full specification" hint="The table on the product page" rows={t.specs} max={LIMITS.specs} onChange={(rows) => setText({ specs: rows })} />
          </div>
        </section>

        <div className="space-y-3">
          <Fold title="Options with a surcharge" hint={draft.options.length ? draft.options.map((o) => o.label[lang as keyof ProductOption["label"]]).filter(Boolean).join(", ") : "More memory, another size, a gift box"}>
            {draft.options.map((o, g) => (
              <div key={g} className="mb-6">
                <div className="mb-2 flex items-center gap-2">
                  <input aria-label={`Option group ${g + 1} name`} placeholder="What the buyer chooses" className={cn(field, white, "font-semibold")} value={o.label[lang as keyof ProductOption["label"]] || ""} onChange={(e) => option(g, { label: { ...o.label, [lang]: e.target.value } })} />
                  <button type="button" className={remover} aria-label={`Remove option group ${g + 1}`} title="Remove" onClick={() => setDraft({ ...draft, options: draft.options.filter((_, i) => i !== g) })}>
                    <X className="size-4" />
                  </button>
                </div>
                {Array.from({ length: LIMITS.choices }, (_, c) => {
                  const choice = o.choices[c] || { name: {}, delta: 0 };
                  const setChoice = (next: typeof choice) => {
                    const choices = o.choices.slice();
                    choices[c] = next;
                    option(g, { choices: choices.map((x) => x || { name: {}, delta: 0 }) });
                  };
                  return (
                    <div key={c} className="mb-2 flex items-center gap-2">
                      <input aria-label={`Choice ${c + 1} of group ${g + 1}`} placeholder={`Choice ${c + 1}`} className={cn(field, white, "min-w-0 flex-1")} value={choice.name[lang as keyof typeof choice.name] || ""} onChange={(e) => setChoice({ ...choice, name: { ...choice.name, [lang]: e.target.value } })} />
                      <span className="text-sm text-neutral-600">+ €</span>
                      <input aria-label={`Surcharge of choice ${c + 1} of group ${g + 1}`} inputMode="decimal" className={cn(field, white, "w-24")} value={String(choice.delta)} onChange={(e) => setChoice({ ...choice, delta: Number(e.target.value.replace(",", ".")) || 0 })} />
                    </div>
                  );
                })}
              </div>
            ))}
            {draft.options.length < LIMITS.options && (
              <Button variant="outline" className="h-10 bg-[#fff]" onClick={() => setDraft({ ...draft, options: [...draft.options, { label: {}, choices: [{ name: {}, delta: 0 }] }] })}>
                <Plus />
                Add a choice
              </Button>
            )}
          </Fold>

          <Fold title="Search engines" hint="Address, title and description for Google">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Address of the page">
                <input
                  className={cn(field, white)}
                  value={t.slug}
                  onChange={(e) => {
                    setTouched({ ...touched, [lang]: true });
                    setText({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") });
                  }}
                />
              </Field>
              <Field label="Photo description">
                <input className={cn(field, white)} placeholder={t.name} value={t.imageAlt} onChange={(e) => setText({ imageAlt: e.target.value })} />
              </Field>
              <Field label="Title" className="sm:col-span-2">
                <input className={cn(field, white)} placeholder={t.name} value={t.seoTitle} onChange={(e) => setText({ seoTitle: e.target.value })} />
              </Field>
              <Field label={'Description, "{price}" shows the current price'} className="sm:col-span-2">
                <textarea rows={2} className={cn(area, white)} placeholder={t.summary} value={t.seoDescription} onChange={(e) => setText({ seoDescription: e.target.value })} />
              </Field>
              <Field label="Long text about the product" className="sm:col-span-2">
                <textarea rows={3} className={cn(area, white)} value={t.description} onChange={(e) => setText({ description: e.target.value })} />
              </Field>
              {canDesign && (
                <Field label="Page of this product" className="sm:col-span-2">
                  <select className={cn(field, white)} value={draft.pages[lang] || ""} onChange={(e) => setDraft({ ...draft, pages: { ...draft.pages, [lang]: e.target.value } })}>
                    <option value="">Built from the template page</option>
                    {data.productPages
                      .filter((p) => p.locale === lang)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} (/{p.slug})
                        </option>
                      ))}
                  </select>
                </Field>
              )}
            </div>
          </Fold>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {saveButton}
          {messages}
        </div>
      </div>
    </AdminPanel>
  );
}
