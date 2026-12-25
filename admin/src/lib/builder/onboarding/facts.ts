import { definition } from "../catalog";
import type { Section, TemplateNode } from "../types";
import type { Brief } from "./shared";

// "Email / hello@example.com", "Opening hours / Monday–Friday / 10:00–18:00" in the library's blocks:
// the value comes from the brief when the AI left it out, and a caption without a value is not shown.
// Recognised by the block's own sample text, so it works in every language of the website.
const EMAIL = /^\S+@\S+\.\S+$/;
const PHONE = /^\+?[\d\s()-]{8,}$/;
const CAPTION = /^(opening hours|working hours|hours|email( us)?|e-mail|address|phone|telephone|visit us|location|(mon|tues|wednes|thurs|fri|satur|sun)day\b.*)$/i;
// What the AI itself wrote as a caption (a card "Phone" in a block whose sample says something else).
const ASKED: [RegExp, (brief: Brief) => string][] = [
  [/^(e-?mail( address| us)?|e-pasts|(эл\. ?|электронная )?почта)$/i, (b) => b.email],
  [/^((tele)?phone( number)?|call us|tālrunis|телефон)$/i, (b) => b.phone],
  [/^((our )?address|visit us|(our )?location|adrese|адрес)$/i, (b) => b.address],
  [/^(((opening|working|operating|business) )?hours( of operation)?|darba laiks|(часы|время) работы)$/i, (b) => b.hours],
];
const asked = (text: string) => ASKED.find(([caption]) => caption.test(text.replace(/:$/, "").trim()))?.[1];
const HINT = /^(get directions|open the map)$/i;
const leaves = (node: TemplateNode): string[] => [...(node.field ? [node.field] : []), ...(node.children ?? []).flatMap(leaves)];

function each(section: Section, by: (values: Record<string, string>, roots: TemplateNode[], sample: (key: string) => string) => Record<string, string>): Section {
  const entry = definition(section.variant);
  if (!entry) return section;
  const samples = new Map(entry.fields.map((f) => [f.key, f.value]));
  const sample = (key: string) => (samples.get(key) ?? "").trim();
  return {
    ...section,
    values: by({ ...section.values }, entry.nodes, sample),
    ...(section.collections
      ? {
          collections: Object.fromEntries(
            Object.entries(section.collections).map(([id, items]) => {
              const group = entry.repeaters?.find((g) => g.id === id);
              return [id, items.map((item) => ({ ...item, values: group?.items[item.template] ? by({ ...item.values }, [group.items[item.template].node], sample) : item.values }))];
            }),
          ),
        }
      : {}),
  };
}

export const ownFacts = (section: Section, brief: Brief) =>
  each(section, (values, roots, sample) => {
    const fill = (key: string, value: string) => {
      if (value && !(values[key] ?? "").trim()) values[key] = value;
    };
    const walk = (node: TemplateNode) => {
      const [first, second] = leaves(node);
      if (node.field && EMAIL.test(sample(node.field)) && node.tag !== "input") fill(node.field, brief.email);
      if (node.field && PHONE.test(sample(node.field)) && node.tag !== "input") fill(node.field, brief.phone);
      if (first && second && leaves(node).length <= 3 && /^(address|visit us)$/i.test(sample(first)) && !PHONE.test(sample(second)) && !EMAIL.test(sample(second)))
        fill(second, brief.address);
      node.children?.forEach(walk);
      const [caption, ...rest] = leaves(node);
      const answer = caption && rest.length && rest.length <= 3 ? asked(values[caption] ?? "") : undefined;
      if (answer && rest.every((key) => !(values[key] ?? "").trim() || HINT.test(sample(key))))
        fill(rest.find((key) => !HINT.test(sample(key))) ?? rest[0], answer(brief));
    };
    roots.forEach(walk);
    return values;
  });

export const withoutLoneCaptions = (section: Section) =>
  each(section, (values, roots, sample) => {
    const text = (key: string) => (values[key] ?? sample(key)).trim();
    const walk = (node: TemplateNode) => {
      // Inner pairs first: a day without hours goes, then the heading above the days.
      node.children?.forEach(walk);
      const [caption, ...rest] = leaves(node);
      if (!caption || !rest.length || rest.length > 14 || (!CAPTION.test(sample(caption)) && !asked(text(caption)))) return;
      if (rest.every((key) => !text(key) || HINT.test(sample(key)))) for (const key of [caption, ...rest]) values[key] = "";
    };
    roots.forEach(walk);
    return values;
  });
