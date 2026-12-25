"use client";
// Colour palette picker (Settings -> Website style): sets the colours of the draft look,
// fonts, corners and spacing stay as chosen. Palettes and their rules: lib/builder/palettes.ts.
import { useState } from "react";
import { Check } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  COLOR_PALETTES,
  paletteById,
  paletteColors,
  paletteStyle,
  textOn,
  type ColorPalette,
  type PaletteMode,
} from "@/lib/builder/palettes";
import type { Look } from "./style-preset-fields";

const MODES: { id: PaletteMode; label: string }[] = [
  { id: "light", label: "Light pages" },
  { id: "full", label: "Full colour" },
];
const SHORT = 12;

export function ColorPaletteFields({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const [mode, setMode] = useState<PaletteMode>(look.style.paletteMode || "light");
  const chosen = paletteById(look.style.palette);
  const [all, setAll] = useState(() => COLOR_PALETTES.findIndex((c) => c.id === look.style.palette) >= SHORT);
  const apply = (palette: ColorPalette, next: PaletteMode) => {
    const { bg, surface, ink, muted, accent } = paletteColors(palette, next);
    onChange({ bg, surface, ink, muted, accent, style: { ...look.style, ...paletteStyle(palette, next) } });
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Label>Colour palette</Label>
          <p className="mt-1 text-sm text-neutral-500">
            Two main colours and one bright accent for buttons. Fonts and corners stay.
          </p>
        </div>
        <div role="group" aria-label="Page background" className="flex rounded-xl bg-white p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => {
                setMode(m.id);
                if (chosen) apply(chosen, m.id);
              }}
              className={`h-11 rounded-lg px-4 text-sm font-medium ${mode === m.id ? "bg-black text-white" : "text-neutral-600 hover:text-black"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {(all ? COLOR_PALETTES : COLOR_PALETTES.slice(0, SHORT)).map((palette) => {
          const c = paletteColors(palette, mode);
          const active = palette.id === look.style.palette;
          return (
            <button
              key={palette.id}
              type="button"
              aria-pressed={active}
              onClick={() => apply(palette, mode)}
              className={`relative overflow-hidden rounded-xl bg-white text-left transition-shadow hover:shadow-[0_6px_18px_rgb(0_0_0/0.1)] ${active ? "shadow-[0_0_0_2px_rgb(0_0_0/0.8)]" : ""}`}
            >
              {/* A small page in the real proportion: 60% page, 30% band, 10% button. */}
              <span className="flex h-24 flex-col" aria-hidden="true">
                <span className="flex flex-1 items-center justify-between px-3" style={{ background: c.bg, color: c.ink }}>
                  <span className="text-xl font-bold">Aa</span>
                  <span
                    className="rounded-md px-3 py-1 text-xs font-semibold"
                    style={{ background: c.button, color: textOn(c.button) }}
                  >
                    Button
                  </span>
                </span>
                <span className="flex h-[30%]">
                  <span className="flex-[3]" style={{ background: c.ink }} />
                  <span className="flex-1" style={{ background: c.accent }} />
                </span>
              </span>
              <span className="block p-3 text-sm font-medium leading-5">{palette.label}</span>
              {active && <Check className="absolute right-2 top-2 size-5 rounded-full bg-white p-0.5 text-black" />}
            </button>
          );
        })}
      </div>
      {!all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="h-11 justify-self-start rounded-xl bg-white px-4 text-sm font-medium hover:bg-neutral-50"
        >
          Show all {COLOR_PALETTES.length} palettes
        </button>
      )}
    </div>
  );
}
