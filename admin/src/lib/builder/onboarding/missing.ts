import type { Section } from "../types";
import { withoutLoneCaptions } from "./facts";
import { PLACEHOLDER } from "./shared";
// Facts the client has not given are written as "[price]", "[opening hours]". The client sees them in the
// draft; a published website never shows them.
const has = (text: string) => text.search(PLACEHOLDER) >= 0;
export function withoutMissing(text: string) {
  if (!has(text)) return text;
  const kept = text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !has(sentence))
        .join(" "),
    )
    .join("\n")
    .trim();
  // A whole sentence about the unknown fact goes; a short label keeps its other words.
  if (kept || text.length > 40) return kept;
  const rest = text
    .replace(PLACEHOLDER, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  return /\p{L}{3}/u.test(rest) ? rest : "";
}
const change = (values: Record<string, string>, by: (text: string) => string) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === "string" ? by(value) : value]));
const each = (section: Section, by: (text: string) => string): Section => ({
  ...section,
  values: change(section.values, by),
  ...(section.collections
    ? { collections: Object.fromEntries(Object.entries(section.collections).map(([id, items]) => [id, items.map((item) => ({ ...item, values: change(item.values, by) }))])) }
    : {}),
});
export const cleanSection = (section: Section) => withoutLoneCaptions(each(section, withoutMissing));
