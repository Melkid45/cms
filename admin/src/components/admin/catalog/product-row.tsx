"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronDown, ExternalLink, Eye, EyeOff, MoreHorizontal, Pencil, Sparkles, Trash2, Upload } from "lucide-react";
import { uploadMedia } from "@/lib/builder/client";
import { replaceFact } from "@/lib/builder/products/facts";
import { formatPrice, LIMITS, productName, STOCK, STOCK_LABELS, type Product, type ProductText, type Stock } from "@/lib/builder/products/shared";
import { Segmented } from "@/components/admin/admin-panel";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AiPhotoDialog, widgetProduct } from "./ai-photos";
import { field, PhotoTiles, small } from "./fields";
import { catalogFetch, productHref, type CatalogData } from "./use-catalog";

// One product of the list: photo, name, price and state; it opens in place for the things that
// change often (Vova, 2026-12-23). The facts are the product's own ("Processor" in one shop,
// "Size" in another), rarer fields are on the product's page.
const number = (value: string) => Number(value.replace(",", "."));

function Editor({ product, data, aiApi, onSaved, onClose }: { product: Product; data: CatalogData; aiApi: string | null; onSaved: (p: Product) => void; onClose: () => void }) {
  const written = data.locales.filter((l) => product.text[l as keyof Product["text"]]);
  const [lang, setLang] = useState(written[0]);
  const [text, setText] = useState(product.text);
  const [price, setPrice] = useState(String(product.price));
  const [oldPrice, setOldPrice] = useState(product.oldPrice == null ? "" : String(product.oldPrice));
  const [stock, setStock] = useState<Stock>(product.stock);
  const [qty, setQty] = useState(product.qty == null ? "" : String(product.qty));
  const [images, setImages] = useState(product.images);
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const key = lang as keyof Product["text"];
  const current = text[key];
  // The first list that has rows: next to the photo, on the card, or the table.
  const list = (["topSpecs", "cardSpecs", "specs"] as const).find((name) => product.text[key]?.[name].length);
  const change = (patch: Partial<ProductText>) => setText((all) => ({ ...all, [key]: { ...all[key]!, ...patch } }));

  async function save() {
    setError("");
    const next = { price: number(price), oldPrice: oldPrice.trim() ? number(oldPrice) : null, qty: qty.trim() ? Math.round(number(qty)) : null };
    if (!price.trim() || Object.values(next).some((n) => n !== null && (!Number.isFinite(n) || n < 0))) return setError("Check the price and the quantity.");
    setBusy("save");
    try {
      // A changed fact changes everywhere the shop repeats it: table, card, description, other languages.
      let changed: Pick<Product, "text" | "options"> = { text, options: product.options };
      for (const l of written) {
        const code = l as keyof Product["text"];
        for (const name of ["topSpecs", "cardSpecs", "specs"] as const)
          product.text[code]![name].forEach((row, i) => {
            const value = text[code]![name][i]?.value;
            if (value !== undefined && value !== row.value) changed = replaceFact(changed, code, row, value.trim());
          });
      }
      const { sku, category, hidden, filters, pages } = product;
      const saved = await catalogFetch<Product>("/api/builder/catalog", {
        method: "PUT",
        body: JSON.stringify({ id: product.id, revision: product.revision, product: { sku, category, hidden, filters, pages, stock, images, ...changed, ...next } }),
      });
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  }
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy("photo");
    setError("");
    try {
      for (const one of [...files].slice(0, LIMITS.images - images.length)) {
        const { url } = await uploadMedia(one);
        setImages((all) => [...all, url].slice(0, LIMITS.images));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload the photo.");
    } finally {
      setBusy("");
      if (file.current) file.current.value = "";
    }
  }
  return (
    <div className="px-1 pt-1 pb-6 sm:pl-20">
      {written.length > 1 && (
        <Segmented className="mb-4 w-fit" active={lang} onSelect={(id) => setLang(id as typeof lang)} items={written.map((l) => [l, l.toUpperCase()])} />
      )}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        {current && (
          <label className="col-span-full block text-sm text-neutral-600">
            Name
            <input className={cn(field, "mt-1.5 text-black")} value={current.name} onChange={(e) => change({ name: e.target.value })} />
          </label>
        )}
        {current &&
          list &&
          current[list].map((row, i) => (
            <label key={`${lang}-${i}`} className="block text-sm text-neutral-600">
              {row.key || "Detail"}
              <input className={cn(field, "mt-1.5 text-black")} value={row.value} onChange={(e) => change({ [list]: current[list].map((r, j) => (j === i ? { ...r, value: e.target.value } : r)) })} />
            </label>
          ))}
        {current && product.text[key]?.priceNote && (
          <label className="col-span-full block text-sm text-neutral-600">
            Line next to the price
            <input className={cn(field, "mt-1.5 text-black")} value={current.priceNote} onChange={(e) => change({ priceNote: e.target.value })} />
          </label>
        )}
        <label className="block text-sm text-neutral-600">
          Price, €
          <input inputMode="decimal" className={cn(field, "mt-1.5 text-black")} value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="block text-sm text-neutral-600">
          Old price, €
          <input inputMode="decimal" placeholder="No discount" className={cn(field, "mt-1.5 text-black")} value={oldPrice} onChange={(e) => setOldPrice(e.target.value)} />
        </label>
        <label className="block text-sm text-neutral-600">
          Stock
          <select className={cn(field, "mt-1.5 text-black")} value={stock} onChange={(e) => setStock(e.target.value as Stock)}>
            {STOCK.map((s) => (
              <option key={s} value={s}>
                {STOCK_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-neutral-600">
          Quantity
          <input inputMode="numeric" placeholder="Not counted" className={cn(field, "mt-1.5 text-black")} value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
      </div>
      {images.length > 0 && (
        <div className="mt-5">
          <PhotoTiles images={images} onChange={setImages} />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <Button className="h-11 px-6" disabled={!!busy} onClick={() => void save()}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
        <input ref={file} type="file" multiple hidden accept="image/png,image/jpeg,image/webp,image/avif" onChange={(e) => void upload(e.target.files)} />
        <Button variant="outline" className="h-11 px-4" disabled={!!busy || images.length >= LIMITS.images} onClick={() => file.current?.click()}>
          <Upload />
          {busy === "photo" ? "Uploading…" : "Upload a photo"}
        </Button>
        {aiApi && (
          <Button variant="outline" className="h-11 px-4" onClick={() => setAi(true)}>
            <Sparkles />
            Create a photo with AI
          </Button>
        )}
        <Link href={`/dashboard/catalog/${product.id}`} className="px-2 text-sm text-neutral-600 underline-offset-4 hover:text-black hover:underline">
          All details
        </Link>
      </div>
      {ai && aiApi && (
        <AiPhotoDialog
          api={aiApi}
          product={widgetProduct(product, lang)}
          onClose={() => setAi(false)}
          onApplied={(asset) => {
            setImages((all) => [asset.url, ...all.filter((u) => u !== asset.url)].slice(0, LIMITS.images));
            setAi(false);
          }}
        />
      )}
    </div>
  );
}

export function ProductRow({
  product: p,
  data,
  locale,
  open,
  busy,
  aiApi,
  onToggle,
  onSaved,
  onHide,
  onDelete,
}: {
  product: Product;
  data: CatalogData;
  locale: string;
  open: boolean;
  busy: boolean;
  aiApi: string | null;
  onToggle: () => void;
  onSaved: (p: Product) => void;
  onHide: () => void;
  onDelete: () => void;
}) {
  const name = productName(p, locale);
  const text = p.text[locale as keyof Product["text"]];
  const href = p.hidden ? "" : productHref(data, p, locale);
  const about = text?.cardSpecs.map((s) => s.value).join(" · ") || text?.summary || p.category;
  const format = data.catalog.settings.priceFormat;
  return (
    <li className="border-b border-[#efefef] last:border-b-0">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-4 py-4 text-left">
          {/* The same tile as in orders: the photo's own white background disappears into it. */}
          <span className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-[#f5f5f5]">
            {p.images[0] && <img src={small(p.images[0])} alt="" loading="lazy" className="absolute inset-0 size-full object-contain p-1.5 mix-blend-multiply" />}
          </span>
          <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
            <span className="block min-w-0 flex-1">
              <span className="block truncate text-base font-semibold">{name}</span>
              <span className="mt-0.5 block truncate text-sm text-neutral-500">{about}</span>
            </span>
            <span className="mt-1 flex items-baseline gap-2 sm:mt-0 sm:w-24 sm:flex-col sm:items-end sm:gap-0">
              <span className="text-base font-semibold">{formatPrice(p.price, format)}</span>
              {p.oldPrice != null && p.oldPrice > p.price && <span className="text-sm text-neutral-500 line-through">{formatPrice(p.oldPrice, format)}</span>}
            </span>
            <span className="mt-1.5 flex gap-1.5 sm:mt-0 sm:w-36 sm:justify-end">
              <span className={cn("rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap", p.hidden || p.stock === "out_of_stock" ? "bg-[#f0f0f0] text-neutral-600" : p.stock === "to_order" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800")}>
                {p.hidden ? "Hidden" : p.stock === "in_stock" ? "On the website" : STOCK_LABELS[p.stock]}
              </span>
            </span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-neutral-500 transition-transform", open && "rotate-180")} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`More for ${name}`} disabled={busy} className="grid size-10 shrink-0 place-items-center rounded-lg text-neutral-500 hover:bg-[#f5f5f5] hover:text-black">
            <MoreHorizontal className="size-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {href && (
              <DropdownMenuItem render={<a href={href} target="_blank" rel="noreferrer" />}>
                <ExternalLink /> Open on the website
              </DropdownMenuItem>
            )}
            <DropdownMenuItem render={<Link href={`/dashboard/catalog/${p.id}`} />}>
              <Pencil /> All details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onHide}>
              {p.hidden ? <Eye /> : <EyeOff />} {p.hidden ? "Show on the website" : "Hide from the website"}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && <Editor key={p.revision} product={p} data={data} aiApi={aiApi} onSaved={onSaved} onClose={onToggle} />}
    </li>
  );
}
