import type { Locale } from "../i18n";
import type { Product, ProductText, Spec } from "./shared";

type Facts = Pick<Product, "text" | "options">;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Changes one fact of a product ("Processor: Ryzen 5 5500") everywhere the same shop repeats it, so
// the page never says two different things: the other lists and texts of that language, the
// included option, and other languages that write the value the same way. Names and addresses stay.
export function replaceFact({ text, options }: Facts, locale: Locale, row: Spec, value: string): Facts {
  const old = row.value.trim();
  // An emptied value or a very short one ("2") is only changed where it was typed.
  const everywhere = old.length >= 4 && value.length > 0;
  const swap = (s: string) => (everywhere ? s.split(old).join(value) : s);
  const change = (t: ProductText, own: boolean): ProductText => {
    const rows = (list: Spec[]) =>
      list.map((r) => {
        const sameValue = same(r.value, old);
        const shorter = r.value.length >= 4 && old.toLowerCase().includes(r.value.trim().toLowerCase());
        const hit = same(r.key, row.key) ? sameValue || (own && everywhere) : everywhere && (sameValue || shorter);
        return hit ? { ...r, value } : r;
      });
    return { ...t, topSpecs: rows(t.topSpecs), cardSpecs: rows(t.cardSpecs), specs: rows(t.specs), summary: swap(t.summary), description: swap(t.description), priceNote: swap(t.priceNote), seoDescription: swap(t.seoDescription) };
  };
  return {
    text: Object.fromEntries(
      Object.entries(text).map(([l, t]) => {
        const repeats = t && [...t.topSpecs, ...t.cardSpecs, ...t.specs].some((r) => same(r.value, old));
        return [l, t && (l === locale || (everywhere && repeats)) ? change(t, l === locale) : t];
      }),
    ),
    options: !everywhere
      ? options
      : options.map((o) => ({
          ...o,
          choices: o.choices.map((c) =>
            c.delta !== 0 ? c : { ...c, name: Object.fromEntries(Object.entries(c.name).map(([l, n]) => [l, n && same(n, old) ? value : n])) },
          ),
        })),
  };
}
