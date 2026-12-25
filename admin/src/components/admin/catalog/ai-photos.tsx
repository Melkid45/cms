"use client";
import { useEffect, useRef, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
import { Dialog, ErrorLine } from "@/components/admin/crm/crm-ui";
import { styleWidget } from "./ai-photos-style";
import { catalogFetch } from "./use-catalog";
import { Segmented } from "@/components/admin/admin-panel";
import type { FitAction } from "@/lib/builder/gat/fit";
import { productName, type Product } from "@/lib/builder/products/shared";

// AI photos for products (Generate Any Tool). The widget <gat-generate> comes from the service;
// the secret key stays on our server (/api/builder/gat), the browser gets a 1-hour token.
// A finished image reaches the product only after "Apply": it is copied into the media library.

interface Asset {
  url: string;
}
let script: Promise<void> | null = null;
function loadWidget(api: string) {
  if (customElements.get("gat-generate")) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${api}/embed/v1.js`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      reject(new Error("AI photo service is unavailable."));
    };
    document.head.appendChild(s);
  });
  return script;
}

export function useAiPhotos(enabled = true) {
  const [api, setApi] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    catalogFetch<{ enabled: boolean; api: string }>("/api/builder/gat")
      .then((d) => setApi(d.enabled ? d.api : ""))
      .catch(() => setApi(""));
  }, [enabled]);
  return api;
}

const absolute = (url: string) => (url.startsWith("/") ? location.origin + url : url);
export const widgetProduct = (p: Pick<Product, "id" | "category" | "text" | "images" | "sku">, locale: string) => {
  const text = p.text[locale as keyof Product["text"]] || Object.values(p.text).find((t) => t?.name);
  return {
    id: p.id,
    name: productName(p as Product, locale),
    description: text?.summary || text?.description || "",
    category: p.category,
    ...(p.images[0] ? { image: absolute(p.images[0]) } : {}),
  };
};

// The service that makes the content, as the client sees it (Vova, 2026-12-24: it must be named).
export const AI_SERVICE = "Harbstone AI";
// only: the one action of the service this window is for, with our name and labels.
type Props = { api: string; only?: FitAction; onError: (message: string) => void } & (
  // The website's photo style instead of a photo.
  | { brand: true; product?: undefined; products?: undefined; onApplied?: undefined; onProduct?: undefined }
  | { brand?: undefined; product: ReturnType<typeof widgetProduct>; onApplied: (asset: Asset) => void; products?: undefined; onProduct?: undefined }
  | { brand?: undefined; products: ReturnType<typeof widgetProduct>[]; onProduct: (product: Product) => void; product?: undefined; onApplied?: undefined }
);

interface ServiceAction {
  id: string;
  title: string;
  options?: { label: string; values: { key?: string; label: string }[] }[];
  tiers?: { key: string }[];
}
// The quality is always the best one, it is not a choice for the client (Vova, 2026-12-24).
// The widget reads its actions through its own api(): it gets only the one for this place, so it
// opens the form at once, without a list, "Back" or an offer to make a video.
// The choice the service makes itself from the uploaded photo.
const AUTO = "Automatic, from your photo";
function narrow(el: HTMLElement, only: FitAction) {
  const widget = el as HTMLElement & { api?: (path: string, ...rest: unknown[]) => Promise<{ actions?: ServiceAction[] }> };
  const original = widget.api?.bind(widget);
  if (!original) return el.setAttribute("action", only.id);
  const label = (text: string) => only.labels[text] || text;
  widget.api = async (path, ...rest) => {
    const data = await original(path, ...rest);
    if (path !== "/actions" || !data.actions) return data;
    return {
      ...data,
      actions: data.actions
        .filter((a) => a.id === only.id)
        .map((a) => ({ ...a, title: only.name, tiers: a.tiers && [a.tiers.find((t) => t.key === "premium") ?? a.tiers[a.tiers.length - 1]].filter(Boolean), options: a.options?.map((o) => ({ ...o, label: label(o.label), values: o.values.map((v) => ({ ...v, label: v.key === "auto" ? AUTO : label(v.label) })) })) })),
    };
  };
}
// The style form opens from the widget's start screen as soon as that is ready.
function openStyle(el: HTMLElement) {
  const root = el.shadowRoot;
  if (!root) return;
  const watch = new MutationObserver(() => {
    const button = root.querySelector<HTMLElement>("#brand");
    if (!button) return;
    watch.disconnect();
    button.click();
  });
  watch.observe(root, { childList: true, subtree: true });
}

export function AiPhotoWidget(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const single = props.product ? JSON.stringify(props.product) : "";
  const many = props.products ? JSON.stringify(props.products) : "";
  const only = props.only ? JSON.stringify(props.only) : "";
  const brand = !!props.brand;
  useEffect(() => {
    let el: HTMLElement | null = null;
    let cancelled = false;
    void loadWidget(props.api)
      .then(() => {
        if (cancelled || !box.current) return;
        el = document.createElement("gat-generate");
        el.setAttribute("api", props.api);
        el.setAttribute("token-url", withSite("/api/builder/gat?view=token"));
        el.setAttribute("lang", "en");
        if (single) el.setAttribute("product", single);
        if (many) el.setAttribute("products", many);
        if (only) narrow(el, JSON.parse(only));
        if (brand) {
          el.dataset.brand = "";
          openStyle(el);
        }
        el.addEventListener("gat:apply", (event) => {
          const detail = (event as CustomEvent<{ productId?: string; applied?: { url: string } }>).detail;
          const url = detail.applied?.url;
          if (!url) return;
          const p = latest.current;
          const name = p.product?.name || p.products?.find((x) => x.id === detail.productId)?.name || "ai-photo";
          catalogFetch<{ asset: Asset; product?: Product }>("/api/builder/gat", {
            method: "POST",
            body: JSON.stringify({ action: "import", url, name, productId: p.products ? detail.productId : undefined }),
          })
            .then((r) => {
              if (p.onApplied) p.onApplied(r.asset);
              else if (r.product) p.onProduct?.(r.product);
            })
            .catch((e) => p.onError(e instanceof Error ? e.message : "Could not save the photo."));
        });
        box.current.replaceChildren(el);
        styleWidget(el);
      })
      .catch((e) => latest.current.onError(e instanceof Error ? e.message : "AI photo service is unavailable."));
    return () => {
      cancelled = true;
      el?.remove();
    };
  }, [props.api, single, many, only, brand]);
  return <div ref={box} />;
}

// A new photo in a window (Vova, 2026-12-24). What suits this product is decided by the server
// (gat/fit.ts); the history is a screen of its own, /dashboard/photos. Errors are shown here.
// place "page": a photo of a website page, made from the owner's own snapshot.
type DialogProps = { api: string; title?: string; place?: "product" | "page"; onClose: () => void } & (
  | { product: ReturnType<typeof widgetProduct>; onApplied: (asset: Asset) => void; products?: undefined; onProduct?: undefined }
  | { products: ReturnType<typeof widgetProduct>[]; onProduct: (product: Product) => void; product?: undefined; onApplied?: undefined }
);
export function AiPhotoDialog({ title = "New photo", place = "product", onClose, ...props }: DialogProps) {
  const [error, setError] = useState("");
  const [fit, setFit] = useState<FitAction[] | null>(null);
  const [chosen, setChosen] = useState("");
  const sample = props.product ?? props.products?.[0];
  const category = props.product?.category || "";
  const name = sample?.name || "";
  useEffect(() => {
    let live = true;
    catalogFetch<{ actions: FitAction[] }>(`/api/builder/gat?view=fit&${new URLSearchParams({ place, category, name })}`)
      .then((d) => live && setFit(d.actions))
      .catch((e) => live && setError(e instanceof Error ? e.message : "AI photo service is unavailable."));
    return () => {
      live = false;
    };
  }, [place, category, name]);
  const only = fit?.find((a) => a.id === chosen) ?? fit?.[0];
  return (
    <Dialog title={title} onClose={onClose} wide>
      <ErrorLine error={error} />
      {!fit && !error && <p className="py-10 text-center text-base text-neutral-500">Looking what suits this place…</p>}
      {fit && !fit.length && <p className="py-10 text-center text-base text-neutral-500">There is no photo type for this place yet.</p>}
      {fit && fit.length > 1 && only && <Segmented className="w-fit" active={only.id} onSelect={setChosen} items={fit.map((a) => [a.id, a.name])} />}
      {only && (
        <>
          {place === "page" && <p className="mt-3 text-base text-neutral-600">Upload your own photo, a phone snapshot is enough. AI makes a professional one from it.</p>}
          {only.hint && <p className="mt-3 mb-1 text-base text-neutral-600">{only.hint}</p>}
          <div className="ai-photo-form">
            <AiPhotoWidget key={only.id} {...({ ...props, only, onError: setError } as Props)} />
          </div>
          <p className="mt-4 text-sm text-neutral-500">Made by {AI_SERVICE}, paid from its balance.</p>
        </>
      )}
    </Dialog>
  );
}
