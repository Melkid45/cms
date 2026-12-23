import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { definition } from "./catalog";
import { LOCALES, siteLanguages, type Locale } from "./i18n";
import { afterPublish } from "./seo/publish";
import { readProject, StoreError, writeProject } from "./server";
import { priceNumber } from "./shop";
import type { CmsPage, Project, Section, TemplateNode } from "./types";

// Delivery prices of a shop in one place (Sales → Delivery). The website's delivery block
// (contact-v20, one page per language) stays the only storage: the calculator, the checkout and
// the orders read it as before; this file writes zones, prices, terms and towns into all
// languages at once, in the draft and in the published page. Fields are found by the block's
// classes, never by field ids. Texts whose number did not change are left as they were written.
const WORDS: Record<Locale, { free: string; always: string; from: string }> = {
  lv: { free: "Bez maksas", always: "vienmēr bez maksas", from: "bez maksas no {n}" },
  ru: { free: "Бесплатно", always: "всегда бесплатно", from: "бесплатно от {n}" },
  en: { free: "Free", always: "always free", from: "free from {n}" },
  de: { free: "Kostenlos", always: "immer kostenlos", from: "kostenlos ab {n}" },
};
const NUMBER = /\d[\d\s ]*(?:[.,]\d+)?/;
const amount = (n: number) => (n % 1 ? n.toFixed(2) : String(n));
const put = (sample: string, n: number) => sample.replace(NUMBER, (m) => amount(n) + (/\s$/.test(m) ? " " : ""));

const has = (node: TemplateNode, cls: string) => (node.attrs?.class ?? "").split(/\s+/).includes(cls);
const nodesOf = (nodes: TemplateNode[] | undefined, test: (n: TemplateNode) => boolean): TemplateNode[] =>
  (nodes ?? []).flatMap((n) => [...(test(n) ? [n] : []), ...nodesOf(n.children, test)]);
const fieldOf = (nodes: TemplateNode[] | undefined, test: (n: TemplateNode) => boolean) => {
  const node = nodesOf(nodes, test)[0];
  return node && (node.field ?? nodesOf(node.children, (n) => !!n.field)[0]?.field);
};
// Field keys of the delivery block, or null for every other block.
function keysOf(section: Section) {
  const entry = definition(section.variant);
  const root = nodesOf(entry?.nodes, (n) => n.attrs?.["data-dlv-calc"] !== undefined)[0];
  if (!entry || !root) return null;
  const inside = root.children;
  const by = (attr: string) => fieldOf(inside, (n) => n.attrs?.[attr] !== undefined);
  return {
    zones: nodesOf(inside, (n) => has(n, "contact__zone")).map((zone) => ({
      name: fieldOf(zone.children, (n) => has(n, "contact__zone-name")),
      note: fieldOf(zone.children, (n) => has(n, "contact__zone-note")),
      price: fieldOf(zone.children, (n) => has(n, "contact__zone-price")),
      term: fieldOf(zone.children, (n) => has(n, "contact__zone-term")),
    })),
    legend: nodesOf(entry.nodes, (n) => has(n, "contact__legend-item")).map((n) => n.field ?? fieldOf(n.children, (c) => !!c.field)),
    free: fieldOf(inside, (n) => has(n, "contact__calc-free")),
    sample: by("data-dlv-min"),
    places: by("data-dlv-places"),
    first: { name: by("data-dlv-zone"), price: by("data-dlv-price"), term: by("data-dlv-term") },
  };
}
type Keys = NonNullable<ReturnType<typeof keysOf>>;
const valueOf = (section: Section, key: string | undefined) =>
  key ? (section.values[key] ?? definition(section.variant)?.fields.find((f) => f.key === key)?.value ?? "").trim() : "";
const placeRows = (text: string) =>
  text
    .split("\n")
    .map((line) => line.split("|").map((x) => x.trim()))
    .filter(([name]) => name)
    .map(([name, zone, km]) => ({ name, zone: Number(zone) - 1, km: km ?? "" }));
const readZone = (section: Section, zone: Keys["zones"][number]) => {
  const price = priceNumber(valueOf(section, zone.price));
  const from = priceNumber(valueOf(section, zone.note));
  return { price: Number.isNaN(price) ? 0 : price, from: Number.isNaN(from) ? null : from };
};

const shown = (page: CmsPage) => page.published?.sections ?? page.sections;
const block = (sections: Section[]) => sections.find((s) => !s.hidden && keysOf(s)?.zones.length);
const deliveryPages = (project: Project) =>
  project.pages.filter((p) => !p.deletedAt && block(shown(p))).sort((a, b) => Number(!!b.published) - Number(!!a.published));

export interface DeliverySettings {
  // Languages with a delivery block, the main language first.
  locales: Locale[];
  page: string; // slug of the first page
  sample: string; // how the website writes money, e.g. "15 €"
  zones: { price: number; from: number | null; name: Partial<Record<Locale, string>>; term: Partial<Record<Locale, string>>; places: string[] }[];
  stamp: string;
}
function settingsOf(project: Project): DeliverySettings | null {
  const main = siteLanguages(project)?.default;
  const pages = deliveryPages(project).sort((a, b) => Number(b.locale === main) - Number(a.locale === main));
  if (!pages.length) return null;
  const first = block(shown(pages[0]))!;
  const keys = keysOf(first)!;
  const rows = placeRows(valueOf(first, keys.places));
  const byLocale = LOCALES.flatMap((locale) => {
    const page = pages.find((p) => p.locale === locale);
    return page ? [{ locale, section: block(shown(page))! }] : [];
  }).sort((a, b) => Number(b.locale === pages[0].locale) - Number(a.locale === pages[0].locale));
  const zones = keys.zones
    .map((zone, index) => ({
      ...readZone(first, zone),
      name: Object.fromEntries(byLocale.map(({ locale, section }) => [locale, valueOf(section, keysOf(section)!.zones[index]?.name)])),
      term: Object.fromEntries(byLocale.map(({ locale, section }) => [locale, valueOf(section, keysOf(section)!.zones[index]?.term)])),
      places: rows.filter((r) => r.zone === index).map((r) => r.name),
    }))
    .filter((zone) => Object.values(zone.name).some(Boolean));
  const result = { locales: byLocale.map((l) => l.locale), page: pages[0].slug, sample: valueOf(first, keys.sample) || "0 €", zones };
  return { ...result, stamp: createHash("sha256").update(JSON.stringify(result)).digest("hex").slice(0, 16) };
}
export const readDelivery = async (siteId: string) => settingsOf(await readProject(siteId));

const words = z.partialRecord(z.enum(LOCALES), z.string().trim().max(80));
export const deliveryInput = z.object({
  stamp: z.string().max(32),
  zones: z
    .array(
      z.object({
        price: z.number().min(0).max(100000),
        from: z.number().positive().max(10000000).nullable(),
        name: words,
        term: words,
        places: z.array(z.string().trim().min(1).max(60).regex(/^[^|\n]*$/, "A town name cannot contain “|”.")).max(500),
      }),
    )
    .min(1)
    .max(10),
});
type Input = z.infer<typeof deliveryInput>;

function fill(section: Section, locale: string, input: Input): Section {
  const keys = keysOf(section);
  if (!keys) return section;
  const values = { ...section.values };
  const set = (key: string | undefined, value: string) => {
    if (key) values[key] = value;
  };
  const say = WORDS[locale as Locale] ?? WORDS.en;
  const money = (n: number) => put(NUMBER.test(valueOf(section, keys.sample)) ? valueOf(section, keys.sample) : "0 €", n);
  const free = valueOf(section, keys.free) || say.free;
  input.zones.forEach((zone, index) => {
    const at = keys.zones[index];
    if (!at) return;
    const now = readZone(section, at);
    const note = valueOf(section, at.note);
    // Free delivery needs no "free from" amount.
    const from = zone.price ? zone.from : null;
    if (now.price !== zone.price) set(at.price, zone.price ? money(zone.price) : free);
    if (now.from !== from || !now.price !== !zone.price)
      set(at.note, from === null ? (zone.price ? "" : say.always) : now.from === null ? say.from.replace("{n}", money(from)) : put(note, from));
    const name = zone.name[locale as Locale];
    if (name && name !== valueOf(section, at.name)) {
      set(at.name, name);
      set(keys.legend[index], name);
    }
    const term = zone.term[locale as Locale];
    if (term !== undefined) set(at.term, term);
  });
  // The result line before a visitor touches the calculator: the first zone.
  const top = keys.zones[0];
  for (const part of ["name", "price", "term"] as const) set(keys.first[part], values[top[part] ?? ""] ?? valueOf(section, top[part]));
  if (keys.places) {
    const rows = placeRows(valueOf(section, keys.places));
    const zoneOf = new Map(input.zones.flatMap((zone, index) => zone.places.map((name) => [name, index] as const)));
    const kept = rows.filter((r) => zoneOf.has(r.name)).map((r) => ({ ...r, zone: zoneOf.get(r.name)! }));
    const known = new Set(rows.map((r) => r.name));
    const added = [...zoneOf].filter(([name]) => !known.has(name)).map(([name, zone]) => ({ name, zone, km: "" }));
    const text = [...kept, ...added].map((r) => [r.name, r.zone + 1, ...(r.km ? [r.km] : [])].join(" | ")).join("\n");
    if (kept.length !== rows.length || added.length || kept.some((r, i) => r.zone !== rows[i].zone)) set(keys.places, text);
  }
  return { ...section, values };
}

export async function saveDelivery(siteId: string, input: Input, client: boolean) {
  const project = await readProject(siteId);
  const current = settingsOf(project);
  if (!current) throw new StoreError("This website has no delivery calculator yet.", 404);
  if (current.stamp !== input.stamp) throw new StoreError("Delivery was changed elsewhere. Reload the page first.", 409);
  if (input.zones.length !== current.zones.length) throw new StoreError("Reload the page first.", 409);
  if (input.zones.some((zone) => current.locales.some((l) => !zone.name[l]))) throw new StoreError("Every zone needs a name in every language.");
  const seen = new Set<string>();
  for (const name of input.zones.flatMap((zone) => zone.places)) {
    const key = name.toLowerCase();
    if (seen.has(key)) throw new StoreError(`“${name}” is in the lists twice. A town belongs to one zone.`);
    seen.add(key);
  }
  const targets = new Set(deliveryPages(project).map((p) => p.id));
  if (client && project.pages.some((p) => targets.has(p.id) && (p.clientAccess?.edit === false || p.clientAccess?.publish === false)))
    throw new StoreError("The delivery page is managed by your web studio.", 403);
  const pages = project.pages.map((page) => {
    if (!targets.has(page.id)) return page;
    const sections = page.sections.map((s) => fill(s, page.locale, input));
    if (!page.published) return { ...page, sections };
    const published = { ...page.published, sections: page.published.sections.map((s) => fill(s, page.published!.locale, input)), updatedAt: new Date().toISOString() };
    return { ...page, sections, published };
  });
  const saved = await writeProject({ ...project, pages }, undefined, "super-admin", { siteId, restore: true });
  for (const page of saved.pages) if (targets.has(page.id) && page.published) void afterPublish(siteId, page.id);
  return settingsOf(saved);
}
