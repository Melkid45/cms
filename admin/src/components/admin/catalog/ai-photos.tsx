"use client";
import { useEffect, useRef, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
import { catalogFetch } from "./use-catalog";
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

export function useAiPhotos() {
  const [api, setApi] = useState<string | null>(null);
  useEffect(() => {
    catalogFetch<{ enabled: boolean; api: string }>("/api/builder/gat")
      .then((d) => setApi(d.enabled ? d.api : ""))
      .catch(() => setApi(""));
  }, []);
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

type Props = { api: string; onError: (message: string) => void } & (
  | { product: ReturnType<typeof widgetProduct>; onApplied: (asset: Asset) => void; products?: undefined; onProduct?: undefined }
  | { products: ReturnType<typeof widgetProduct>[]; onProduct: (product: Product) => void; product?: undefined; onApplied?: undefined }
);

export function AiPhotoWidget(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const single = props.product ? JSON.stringify(props.product) : "";
  const many = props.products ? JSON.stringify(props.products) : "";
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
      })
      .catch((e) => latest.current.onError(e instanceof Error ? e.message : "AI photo service is unavailable."));
    return () => {
      cancelled = true;
      el?.remove();
    };
  }, [props.api, single, many]);
  return <div ref={box} />;
}
