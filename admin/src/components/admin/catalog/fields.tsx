"use client";
/* eslint-disable @next/next/no-img-element */
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

// Form parts shared by the catalogue list (product-row.tsx) and the product's page (product-form.tsx).
const look = "w-full rounded-xl bg-[#f5f5f5]! px-3.5 text-base text-black outline-none placeholder:text-neutral-400 focus:bg-white! focus:shadow-[0_0_0_2px_rgb(0_0_0/0.8)]";
export const field = cn(look, "h-11");
export const area = cn(look, "block field-sizing-content resize-y py-2.5 leading-relaxed");
export const small = (url: string) => `${url}${url.includes("?") ? "&" : "?"}w=320`;

export function Field({ label, className, children }: { label: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn("block min-w-0 text-sm text-neutral-600", className)}>
      {label}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

// Photos as tiles, the first one is the main photo.
export function PhotoTiles({ images, onChange }: { images: string[]; onChange: (images: string[]) => void }) {
  const move = (from: number, to: number) => {
    const next = images.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const button = "grid size-8 place-items-center rounded-lg text-neutral-600 hover:bg-white hover:text-black";
  if (!images.length) return null;
  return (
    <ul className="flex flex-wrap gap-3">
      {images.map((url, i) => (
        <li key={url} className="rounded-xl bg-[#f5f5f5] p-1.5">
          <img src={small(url)} alt={i === 0 ? "Main photo" : `Photo ${i + 1}`} className="size-24 rounded-lg object-contain mix-blend-multiply" />
          <span className="mt-1 flex justify-center">
            {i > 0 && (
              <button type="button" className={button} aria-label={`Move photo ${i + 1} forward`} title="Move forward" onClick={() => move(i, i - 1)}>
                <ArrowLeft className="size-4" />
              </button>
            )}
            <button type="button" className={button} aria-label={`Remove photo ${i + 1}`} title="Remove" onClick={() => onChange(images.filter((_, j) => j !== i))}>
              <X className="size-4" />
            </button>
            {i < images.length - 1 && (
              <button type="button" className={button} aria-label={`Move photo ${i + 1} back`} title="Move back" onClick={() => move(i, i + 1)}>
                <ArrowRight className="size-4" />
              </button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
