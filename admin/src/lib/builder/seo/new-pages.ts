import "server-only";
import { aiComplete } from "../ai";
import { createSection, definition } from "../catalog";
import { siteLanguages, pageHref, pagePrefix } from "../i18n";
import { catalogProductOf } from "../products/apply";
import { slugify } from "../products/shared";
import { readProject, StoreError, writeProject } from "../server";
import type { CmsPage, Menu, Project, Section } from "../types";
import { businessFacts, faqKeys, faqSectionOf, factFlags, languageFlags, parseJson, siteCorpus, spend } from "./assistant";
import { LANGUAGE_NAME } from "./assistant-prompts";
import { pageContent } from "./content";
import type { AddressIdea, PlanKeyword } from "./plan-shared";
import { afterPublish } from "./publish";

// SEO Pro: a missing page is written as a DRAFT from the website's own blocks (a copy of the page
// that fits best, with new texts), and an address is changed together with a permanent redirect.
const newId = () => crypto.randomUUID();
const one = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const isLive = (p: CmsPage) => !p.deletedAt && !!p.published;

// A text block without pictures and cards: it can be repeated for every part of the new page.
const plainText = (section: Section) => {
  const entry = definition(section.variant);
  if (entry?.family !== "content" || section.hidden || entry.repeaters?.length) return false;
  const has = (type: string) => entry.fields.some((f) => f.type === type);
  return has("heading") && has("textarea") && !entry.fields.some((f) => ["image", "video"].includes(f.type) && (section.values[f.key] ?? f.value));
};
// The best page to copy: same language, with a text block, questions and products or services.
function modelPage(project: Project, locale: string) {
  const score = (page: CmsPage) => {
    const families = new Set(page.published!.sections.filter((s) => !s.hidden).map((s) => definition(s.variant)?.family));
    if (!families.has("hero")) return 0;
    return (
      1 +
      (page.published!.sections.some(plainText) ? 4 : 0) +
      (faqSectionOf(page.published!.sections) ? 3 : 0) +
      (families.has("pricing") || families.has("services") ? 2 : 0) +
      (families.has("contact") ? 1 : 0)
    );
  };
  return project.pages
    .filter((p) => isLive(p) && p.locale === locale && p.id !== project.layout.homePageId && !catalogProductOf(project, p.id))
    .map((page) => ({ page, score: score(page) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.page;
}
interface Written {
  title: string;
  heading: string;
  lead: string;
  parts: { heading: string; paragraphs: string[] }[];
  faq: { q: string; a: string }[];
  seoTitle: string;
  seoDescription: string;
}
const RULES = [
  "You write one helpful page for the website of a small business. The page answers a search in Google and leads the reader to the products or services of the business.",
  "About the business (services, prices, terms, brands, places, delivery, guarantees, experience) use ONLY facts from the text below. Never invent numbers, prices, test results, customers or promises.",
  "General advice on the topic may come from common knowledge, but only timeless, widely accepted advice, without numbers, model names or performance figures that are not in the text below.",
  "Write like a calm expert who talks to a customer: concrete, short sentences, no filler, no superlatives, no keyword stuffing. Correct grammar of the language, words that native speakers use.",
  'Answer with one JSON object only: {"title":"short page name, 2-6 words","heading":"main heading with the search phrase in natural form, up to 80 characters","lead":"1-2 sentences","parts":[{"heading":"","paragraphs":["",""]}],"faq":[{"q":"","a":""}],"seoTitle":"30-60 characters","seoDescription":"90-155 characters"}.',
  "4 or 5 parts, each with 1-3 paragraphs of 30-70 words. 4 questions with answers of 1-3 sentences; they must not repeat the parts. Plain text, no markdown.",
].join("\n");
function readWritten(text: string): Written {
  const raw = parseJson(text) as Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
  const out: Written = {
    title: one(raw?.title, 80),
    heading: one(raw?.heading, 120),
    lead: one(raw?.lead, 400),
    parts: list(raw?.parts)
      .map((p) => ({ heading: one(p?.heading, 120), paragraphs: (Array.isArray(p?.paragraphs) ? p.paragraphs : []).map((t) => one(t, 900)).filter(Boolean) }))
      .filter((p) => p.heading && p.paragraphs.length)
      .slice(0, 6),
    faq: list(raw?.faq)
      .map((f) => ({ q: one(f?.q, 160), a: one(f?.a, 600) }))
      .filter((f) => f.q && f.a)
      .slice(0, 6),
    seoTitle: one(raw?.seoTitle, 70),
    seoDescription: one(raw?.seoDescription, 170),
  };
  if (!out.title || !out.heading || out.parts.length < 2) throw new StoreError("The page could not be written. Please try again.", 502);
  return out;
}

// Copies the sections with new ids and puts the new texts in.
function compose(project: Project, model: CmsPage, text: Written): Section[] {
  const source = model.published!.sections.filter((s) => !s.hidden);
  const copy = (section: Section): Section => {
    const { form, ...rest } = structuredClone(section);
    // The form itself stays on the page it was made on; both pages use it.
    return { ...rest, ...(form ? { formId: form.id } : {}), id: newId() };
  };
  const own =
    source.find(plainText) ??
    project.pages
      .filter((p) => isLive(p) && p.locale === model.locale)
      .flatMap((p) => p.published!.sections)
      .find(plainText);
  const base = own ? copy(own) : createSection("content-v20");
  const entry = definition(base.variant)!;
  const headingKey = entry.fields.find((f) => f.type === "heading")!.key;
  const textKeys = entry.fields.filter((f) => f.type === "textarea").map((f) => f.key);
  const texts = text.parts.map((part): Section => {
    const values = Object.fromEntries(entry.fields.map((f) => [f.key, ""]));
    values[headingKey] = part.heading;
    textKeys.forEach((key, i) => {
      values[key] = (i === textKeys.length - 1 ? part.paragraphs.slice(i).join(" ") : part.paragraphs[i]) || "";
    });
    return { ...structuredClone(base), id: newId(), values };
  });
  const out: Section[] = [];
  let placed = false;
  const place = () => {
    if (!placed) out.push(...texts);
    placed = true;
  };
  const marked = source.some(plainText);
  source.forEach((section, index) => {
    if (plainText(section)) return place();
    const item = definition(section.variant);
    const next = copy(section);
    if (item?.family === "hero" && index === 0) {
      const heading = item.fields.find((f) => f.type === "heading");
      const lead = item.fields.find((f) => f.type === "textarea");
      // Breadcrumbs repeat the page name.
      for (const [key, value] of Object.entries(next.values)) if (value === model.published!.title) next.values[key] = text.title;
      if (heading) next.values[heading.key] = text.heading;
      if (lead) next.values[lead.key] = text.lead;
    }
    if (item?.family === "faq" && item.repeaters?.length) {
      place();
      if (!text.faq.length) return;
      const keys = faqKeys(section.variant, 0);
      next.collections = {
        ...next.collections,
        [item.repeaters[0].id]: text.faq.map((f) => ({ id: newId(), template: 0, values: { [keys.q]: f.q, [keys.a]: f.a } })),
      };
    }
    out.push(next);
    // No text block on the copied page: the texts follow the first screen.
    if (index === 0 && !marked) place();
  });
  return out;
}
const freeSlug = (project: Project, wanted: string, self?: string) => {
  const base = slugify(wanted).slice(0, 70).replace(/-+$/, "") || "page";
  const taken = new Set(project.pages.filter((p) => p.id !== self).flatMap((p) => [p.slug, p.published?.slug]));
  let slug = base;
  for (let count = 2; taken.has(slug); count++) slug = `${base}-${count}`;
  return slug;
};

export async function writePage(siteId: string, wish: { locale: string; title: string; phrases: string[] }, model: string) {
  const project = await readProject(siteId);
  const from = modelPage(project, wish.locale);
  if (!from) throw new StoreError("The website has no page to build from in this language yet.", 409);
  const same = project.pages.filter((p) => isLive(p) && p.locale === wish.locale);
  const outline = (p: CmsPage) => pageContent(p.published!.sections).outline.join("\n");
  const isProduct = (p: CmsPage) => !!catalogProductOf(project, p.id);
  const pages = [from, ...same.filter((p) => p !== from && !isProduct(p)).sort((a, b) => outline(b).length - outline(a).length)];
  const products = same.filter(isProduct).slice(0, 30);
  const facts = [
    "BUSINESS:",
    businessFacts(project),
    ...pages.slice(0, 8).map((p) => `PAGE ${p.title}\n${outline(p).slice(0, 1800)}`),
    ...(products.length ? [`PRODUCTS:\n${products.map((p) => `${p.title}: ${one(p.published!.seo.description, 160)}`).join("\n")}`] : []),
  ].join("\n\n");
  const answer = await spend(siteId, () =>
    aiComplete({
      system: RULES,
      user: `${facts}\n\nLANGUAGE: ${LANGUAGE_NAME[wish.locale] || wish.locale}\nPAGE TO WRITE: ${wish.title}\nSEARCHES IT ANSWERS: ${wish.phrases.join("; ")}`,
      maxTokens: 6000,
      model,
      json: true,
    }),
  );
  const text = readWritten(answer.text);
  const all = [text.title, text.heading, text.lead, ...text.parts.flatMap((p) => [p.heading, ...p.paragraphs]), ...text.faq.flatMap((f) => [f.q, f.a]), text.seoTitle, text.seoDescription].join("\n");
  // Read again: the writing takes a while and the website may have been edited meanwhile.
  const next = await readProject(siteId);
  const phrase = wish.phrases[0];
  const page: CmsPage = {
    id: newId(),
    title: text.title,
    slug: freeSlug(next, phrase && slugify(phrase).length <= 60 ? phrase : text.title),
    locale: wish.locale,
    status: "Draft",
    sections: compose(project, from, text),
    seo: { title: text.seoTitle, description: text.seoDescription, keywords: wish.phrases.join(", "), image: from.published!.seo.image, noindex: false },
    updatedAt: new Date().toISOString(),
  };
  next.pages.push(page);
  await writeProject(next, undefined, "super-admin", { siteId });
  return { pageId: page.id, flags: [...factFlags(all, siteCorpus(project), ""), ...languageFlags(all, wish.locale)] };
}

// Publishes the page and puts a link into the footer: a page without links is hardly found by Google.
export async function publishPage(siteId: string, pageId: string) {
  const project = await readProject(siteId);
  const page = project.pages.find((p) => p.id === pageId && !p.deletedAt);
  if (!page) throw new StoreError("The page was deleted.", 404);
  const linked = (menu: Menu) => menu.items.some((i) => i.pageId === pageId || i.children.some((c) => c.pageId === pageId));
  const menus = project.menus.filter((m) => project.layout.footerMenus.includes(m.id) && (!m.locale || m.locale === page.locale));
  if (menus.length && !menus.some(linked)) menus[menus.length - 1].items.push({ id: newId(), label: page.title, pageId, url: "", children: [] });
  await writeProject(project, pageId, "super-admin", { siteId });
  void afterPublish(siteId, pageId);
}

// ------------------------------------------------------------------ addresses
const stems = (value: string) => [...new Set(slugify(value).split("-").filter((w) => w.length > 2).map((w) => w.slice(0, 4)))];
// Words of the person who searches, not of the page.
const SEARCHER = /near me|nearby|рядом|поблизости|netālu|tuvumā|in der nähe/i;
// Only addresses that say little about the agreed searches; a good one is never touched.
export function addressIdeas(project: Project, keywords: PlanKeyword[]): AddressIdea[] {
  const homes = new Set([project.layout.homePageId]);
  const group = project.pages.find((p) => p.id === project.layout.homePageId)?.translationGroup;
  if (group) for (const p of project.pages) if (p.translationGroup === group) homes.add(p.id);
  const ideas: AddressIdea[] = [];
  for (const page of project.pages.filter(isLive)) {
    if (homes.has(page.id) || catalogProductOf(project, page.id)) continue;
    const phrases = keywords.filter((k) => k.status === "yes" && k.pageId === page.id && k.intent !== "info" && !SEARCHER.test(k.phrase)).map((k) => k.phrase);
    const current = page.published!.slug;
    const have = new Set(stems(current));
    const fits = phrases.some((phrase) => {
      const want = stems(phrase);
      return want.filter((s) => have.has(s)).length * 2 >= want.length;
    });
    if (!phrases.length || fits) continue;
    const to = freeSlug(project, phrases[0], page.id);
    if (to !== current) ideas.push({ pageId: page.id, title: page.title, locale: page.locale, from: current, to });
  }
  return ideas;
}
export async function changeAddress(siteId: string, siteKey: string, pageId: string, keywords: PlanKeyword[]) {
  const project = await readProject(siteId);
  const idea = addressIdeas(project, keywords).find((i) => i.pageId === pageId);
  if (!idea) throw new StoreError("This address is fine already.", 409);
  const { locale } = idea;
  const prefix = pagePrefix(siteLanguages(project), locale);
  const path = (slug: string) => `/${prefix ? `${prefix}/` : ""}${slug}`;
  const oldHref = pageHref(project, siteKey, { slug: idea.from, locale });
  const newHref = pageHref(project, siteKey, { slug: idea.to, locale });
  // Links typed by hand inside the blocks lead straight to the new address.
  const relink = <T,>(value: T): T =>
    JSON.parse(
      JSON.stringify(value)
        .replaceAll(`"${oldHref}"`, `"${newHref}"`)
        .replaceAll(`"${oldHref}#`, `"${newHref}#`)
        .replaceAll(`](${oldHref})`, `](${newHref})`),
    ) as T;
  const next: Project = {
    ...project,
    menus: relink(project.menus),
    layout: relink(project.layout),
    pages: project.pages.map((p) => {
      const page = { ...p, sections: relink(p.sections), ...(p.published ? { published: { ...p.published, sections: relink(p.published.sections) } } : {}) };
      if (p.id !== pageId) return page;
      return { ...page, slug: idea.to, published: { ...page.published!, slug: idea.to, updatedAt: new Date().toISOString() } };
    }),
    seo: {
      ...project.seo,
      // Google and old links reach the page at its new address (permanent redirect).
      redirects: [
        ...(project.seo?.redirects ?? []).filter((r) => r.from !== path(idea.from) && r.from !== path(idea.to)),
        { id: newId(), from: path(idea.from), to: pageId },
      ],
    },
  };
  await writeProject(next, undefined, "super-admin", { siteId, restore: true });
  void afterPublish(siteId, pageId);
  return { pageId, title: idea.title, locale, from: path(idea.from), to: path(idea.to), at: new Date().toISOString() };
}
