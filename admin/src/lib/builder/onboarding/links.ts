import { definition } from "../catalog";
import { pageHref } from "../i18n";
import type { CmsPage, ContentAction, Project, Section, TemplateNode } from "../types";
import type { Brief } from "./shared";

// The library's blocks carry sample links (hello@example.com, a London phone, /services-collection.html).
// A new website gets the client's own: contacts, its pages or its contact form. A link with nothing
// behind it is switched off (action "none": the button is not shown), never left as a sample.
const tree = (node: TemplateNode): TemplateNode[] => [node, ...(node.children ?? []).flatMap(tree)];
const OFF: ContentAction = { type: "none", target: "none" };
type Place = { project: Pick<Project, "languages">; siteKey: string; pages: CmsPage[]; page: CmsPage; brief: Brief };

function target(sample: string, label: string, { project, siteKey, pages, page, brief }: Place): string | null {
  const to = (slug: string) => {
    const found = pages.find((p) => p.slug === slug && p.id !== page.id);
    return found ? pageHref(project, siteKey, found) : null;
  };
  const form = () => {
    for (const section of page.sections) {
      const entry = section.hidden ? undefined : definition(section.variant);
      if (entry?.family !== "contact") continue;
      const nodes = entry.nodes.flatMap(tree);
      if (!nodes.some((n) => n.tag === "form")) continue;
      const own = nodes.find((n) => n.tag === "section")?.attrs?.id;
      return `#${own ? `${section.id}-${own}` : section.id}`;
    }
    return null;
  };
  const phone = brief.phone.replace(/[^+\d]/g, "");
  const contact = () => form() ?? to("contacts") ?? (brief.email ? `mailto:${brief.email}` : phone ? `tel:${phone}` : null);
  const social = (host: string) => brief.social.find((url) => url.includes(host)) ?? null;
  const place = encodeURIComponent(brief.address);
  if (sample.startsWith("mailto:")) return label.includes("@") ? (brief.email ? `mailto:${brief.email}` : null) : contact();
  if (sample.startsWith("tel:")) return phone ? `tel:${phone}` : null;
  if (/services/.test(sample)) return to("services") ?? to("prices") ?? contact();
  if (/projects|#work/.test(sample)) return to("gallery") ?? to("services") ?? contact();
  if (/about|studio/.test(sample)) return to("about") ?? contact();
  if (/wa\.me|whatsapp/.test(sample)) return social("wa.me") ?? social("whatsapp");
  if (/t\.me/.test(sample)) return social("t.me");
  if (/facebook\.com\/sharer/.test(sample)) return sample;
  for (const host of ["facebook.com", "instagram.com"]) if (sample.includes(host)) return social(host);
  if (/waze/.test(sample)) return place ? `https://waze.com/ul?q=${place}` : null;
  if (/google\.com\/maps|openstreetmap/.test(sample)) return place ? `https://www.google.com/maps/search/?api=1&query=${place}` : null;
  if (sample === "/") return sample;
  return contact();
}

export function ownLinks(section: Section, place: Place): Section {
  const entry = definition(section.variant);
  if (!entry) return section;
  const sample = new Map(entry.fields.map((f) => [f.key, f.value]));
  const nodes = [...entry.nodes, ...(entry.repeaters ?? []).flatMap((g) => g.items.map((i) => i.node))].flatMap(tree);
  const apply = <T extends { values: Record<string, string>; actions?: Record<string, ContentAction> }>(part: T, keys: string[]): T => {
    const values = { ...part.values };
    const actions = { ...part.actions };
    for (const key of keys) {
      const was = sample.get(key) ?? "";
      if (!was || (values[key] ?? was) !== was) continue;
      const node = nodes.find((n) => n.bindings?.href === key);
      if (!node) continue;
      const labels = tree(node).flatMap((n) => (n.field ? [n.field] : []));
      const href = target(was, labels.map((k) => sample.get(k) ?? "").join(" "), place);
      const empty = labels.length > 0 && !tree(node).some((n) => n.tag === "img" || n.tag === "svg") && labels.every((k) => !(values[k] ?? "").trim());
      if (href && !empty) values[key] = href;
      else {
        values[key] = "";
        actions[key] = OFF;
      }
    }
    return { ...part, values, ...(Object.keys(actions).length ? { actions } : {}) };
  };
  const urls = entry.fields.filter((f) => f.type === "url").map((f) => f.key);
  const listed = new Set((entry.repeaters ?? []).flatMap((g) => g.items.flatMap((i) => i.fields)));
  const next = apply(section, urls.filter((key) => !listed.has(key)));
  if (!section.collections) return next;
  const collections = Object.fromEntries(
    Object.entries(section.collections).map(([id, items]) => {
      const group = entry.repeaters?.find((g) => g.id === id);
      return [id, items.map((item) => apply(item, (group?.items[item.template]?.fields ?? []).filter((key) => urls.includes(key))))];
    }),
  );
  return { ...next, collections };
}

// A translated page: links to other pages and to its own form lead to the same places in its language.
export function translatedLinks(section: Section, locale: string, from: CmsPage[], to: CmsPage[], project: Pick<Project, "languages">, siteKey: string): Section {
  const same = new Map<string, string>();
  for (const page of from) {
    const twin = to.find((p) => p.id === `${page.id}-${locale}`);
    if (twin) same.set(pageHref(project, siteKey, page), pageHref(project, siteKey, twin));
    for (const s of page.sections) {
      const own = definition(s.variant)?.nodes.flatMap(tree).find((n) => n.tag === "section")?.attrs?.id;
      if (own) same.set(`#${s.id}-${own}`, `#${s.id}-${locale}-${own}`);
      else same.set(`#${s.id}`, `#${s.id}-${locale}`);
    }
  }
  const change = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, same.get(value) ?? value]));
  return {
    ...section,
    values: change(section.values),
    ...(section.collections ? { collections: Object.fromEntries(Object.entries(section.collections).map(([id, items]) => [id, items.map((item) => ({ ...item, values: change(item.values) }))])) } : {}),
  };
}
