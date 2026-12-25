// Colour palettes (2026-12-25): three colours in the 60 / 30 / 10 proportion.
// base = 60% (background), second = 30% (text and contrast sections), accent = 10% (buttons, highlights).
// A palette sets colours only: fonts, corners, spacing and button shape stay as chosen.
import type { SiteStyle } from "./style-presets";

export interface ColorPalette {
  id: string;
  label: string;
  base: string;
  second: string;
  accent: string;
}
export const PALETTE_MODES = ["light", "full"] as const;
export type PaletteMode = (typeof PALETTE_MODES)[number];

const p = (id: string, label: string, base: string, second: string, accent: string): ColorPalette => ({ id, label, base, second, accent });

export const COLOR_PALETTES: ColorPalette[] = [
  p("emerald-volt", "Emerald, lilac, volt", "#004334", "#d8c1ff", "#e4ff00"),
  p("gunmetal-orange", "Gunmetal, silver, orange", "#11131b", "#e8eaed", "#ff5800"),
  p("butter-cocoa", "Butter, cocoa, electric blue", "#ffe590", "#472416", "#1b68ff"),
  p("merlot-daybreak", "Merlot, ember, daybreak", "#590006", "#f25b34", "#fcd846"),
  p("blue-hour", "Blue hour, porcelain, solar", "#1b5692", "#f9ecea", "#eb5200"),
  p("velvet-lilac", "Velvet red, starlight, lilac", "#b11612", "#f2f0e7", "#e8b9ff"),
  p("lucia-coral", "Bright blue, chrome, coral", "#007feb", "#f2f0e7", "#ff988f"),
  p("harbour-peach", "Harbour blue, aqua, peach", "#407dbe", "#98cdd7", "#f5ad86"),
  p("cobalt-plum", "Cobalt, plum, pink", "#003aa8", "#3a1342", "#ff6d92"),
  p("sky-hot-pink", "Sky, polar white, hot pink", "#009ed1", "#fdfdff", "#ef2ca1"),
  p("coffee-tangerine", "White, coffee, tangerine", "#ffffff", "#7b391e", "#ff4200"),
  p("raspberry-turquoise", "Raspberry, white, turquoise", "#e80078", "#fdfbfe", "#01fcd1"),
  p("glacier-lemon", "Glacier, navy, lemon", "#89d1f6", "#001b3b", "#f1f000"),
  p("pine-burgundy", "Pale pine, burgundy, oat", "#d5ead9", "#6b0015", "#eac7a9"),
  p("forest-racing", "Forest, coffee, racing orange", "#002a19", "#a75519", "#ff4900"),
  p("sky-crimson", "Sky, white, crimson", "#0090d3", "#ffffff", "#e20012"),
  p("stone-lime", "Stone, jet black, lime", "#d2cac2", "#171216", "#dcf700"),
  p("midnight-cobalt", "Midnight, white, cobalt", "#0a090d", "#ffffff", "#003aaf"),
  p("ink-amber", "Ink blue, oat ivory, amber", "#112c41", "#eae8dd", "#fc6926"),
  p("teal-lime", "Deep teal, mist, acid lime", "#004965", "#b5d3dc", "#e0f678"),
  p("graphite-signal", "Graphite, ice, signal red", "#122426", "#dee9eb", "#ff0021"),
  p("mocha-caramel", "Mocha, champagne, caramel", "#5f442f", "#fbd294", "#d96f02"),
  p("obsidian-red", "Obsidian, sea green, red", "#0c0c0a", "#5dad90", "#bb000c"),
  p("yellow-lavender", "Electric yellow, black, lavender", "#fdee00", "#0c0c0a", "#ca73f4"),
  p("ocean-orange", "Ocean, mist, vivid orange", "#00669a", "#a7d3ee", "#ff6700"),
  p("plum-violet", "Plum, warm ivory, violet", "#492747", "#f9ddd2", "#b129b6"),
  p("forest-cream", "Forest, old cream, burnt orange", "#00492c", "#fdeadc", "#ff5e03"),
  p("cream-orchid", "Cream, ink, orchid", "#f0eade", "#040404", "#fa5acc"),
  p("teal-cream", "Dark teal, cream, orange", "#003a36", "#f4eddf", "#ff6a00"),
  p("alpine-lemon", "Alpine blue, navy, lemon", "#54b2f0", "#051d54", "#f7ec00"),
  p("lavender-rose", "Deep lavender, soft violet, rose", "#401679", "#9877e7", "#ff3a6c"),
  p("sky-scarlet", "Sky, cloud white, scarlet", "#0088d0", "#fef5f4", "#ff2346"),
  p("sky-carrot", "Sky, cloud white, carrot", "#0088d0", "#fef5f4", "#fe4f0b"),
  p("cherry-amber", "Cherry, powder, amber", "#660027", "#fef5f4", "#ffcd00"),
];
export const paletteById = (id?: string) => COLOR_PALETTES.find((c) => c.id === id);

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => "#" + v.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
export const mixColors = (a: string, b: string, share: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(x.map((v, i) => v * share + y[i] * (1 - share)));
};
export function luminance(c: string) {
  const [r, g, b] = rgb(c).map((n) => {
    const v = n / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastOf(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
// White where it reads well (4.5:1), otherwise near-black.
export const textOn = (c: string) => (contrastOf(c, "#ffffff") >= 4.5 ? "#ffffff" : "#111111");
const isOrange = (c: string) => {
  const [r, g, b] = rgb(c);
  return r > g && g >= b && g - b >= 0.15 * (r - b);
};
// Moves a colour towards another one until the check passes.
function until(color: string, towards: string, ok: (c: string) => boolean) {
  let next = color;
  for (let step = 1; step <= 25 && !ok(next); step++) next = mixColors(towards, color, step / 25);
  return next;
}

export interface PaletteColors {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  // Main button: the accent, or the text colour when the accent is lost on the page (lemon on white).
  button: string;
}
const visibleOn = (c: string, bg: string) => {
  const [a, b] = [rgb(c), rgb(bg)];
  const distance = Math.hypot(...a.map((v, i) => v - b[i]));
  return contrastOf(c, bg) >= 1.5 || (luminance(bg) < 0.5 && distance >= 180);
};
// light = the pale colour of the palette (or a pale tint of it) as the page, the deep one as text
// and contrast sections. full = the 60% colour is the page itself.
export function paletteColors(palette: ColorPalette, mode: PaletteMode): PaletteColors {
  const { base, second } = palette;
  // Reds, pinks and blues look right with white text: a small step darker makes it readable.
  // Oranges would turn to brick, they keep their colour and take dark text.
  const accent = contrastOf(palette.accent, "#ffffff") >= 3.3 && !isOrange(palette.accent) ? until(palette.accent, "#000000", (c) => contrastOf(c, "#ffffff") >= 4.5) : palette.accent;
  let bg: string;
  let ink: string;
  if (mode === "light") {
    const [pale, deep] = luminance(base) >= luminance(second) ? [base, second] : [second, base];
    bg = until(pale, "#ffffff", (c) => luminance(c) >= 0.8);
    ink = until(deep, "#000000", (c) => contrastOf(c, bg) >= 7);
  } else {
    const towards = contrastOf("#ffffff", base) >= 3 ? "#ffffff" : "#000000";
    // Mid-tone page: first the text goes to pure white/black, then the page itself steps away from it.
    ink = until(second, towards, (c) => contrastOf(c, base) >= 4.5);
    bg = until(base, towards === "#ffffff" ? "#000000" : "#ffffff", (c) => contrastOf(ink, c) >= 4.5);
  }
  // Cards keep the text readable: the step from the page shrinks when the contrast is tight.
  const surface = until(mixColors(bg, ink, 0.93), bg, (c) => contrastOf(ink, c) >= 4.5);
  const muted = until(mixColors(ink, bg, 0.72), ink, (c) => contrastOf(c, bg) >= 4.5 && contrastOf(c, surface) >= 4.5);
  return { bg, surface, ink, muted, accent, button: visibleOn(accent, bg) ? accent : ink };
}
// Values of project.style a palette sets; the rest of the style stays.
export function paletteStyle(palette: ColorPalette, mode: PaletteMode): Pick<SiteStyle, "palette" | "paletteMode" | "surface" | "muted" | "buttonColor"> {
  const c = paletteColors(palette, mode);
  return { palette: palette.id, paletteMode: mode, surface: c.surface, muted: c.muted, buttonColor: c.button };
}
