import "server-only";
import { readAssistant } from "./assistant";
import { pageHref } from "../i18n";
import { readProject } from "../server";
import { addressIdeas } from "./new-pages";
import { seoLevel } from "./pack";
import { isWorking } from "./plan";
import type { Suggestion, SuggestionChange, SuggestionType } from "./assistant-shared";
import type { SeoPlan, SeoProgress } from "./plan-shared";
const FIELD: Partial<Record<SuggestionType, string>> = {
  alt: "Photo described for Google",
  heading: "Heading rewritten",
  h1: "Main heading rewritten",
  lead: "Short answer added at the top",
  link: "Links to related pages added",
  translation: "Text translated",
  date: "Old year corrected",
};
function stepName(s: Suggestion, c: SuggestionChange) {
  if (c.target.kind === "seo")
    return { title: "New title for Google", description: "New description for Google", keywords: "Search words added" }[c.target.field];
  if (c.target.kind === "faq-add") return "Questions and answers added";
  if (c.target.kind === "section-add") return "New section added: questions and answers";
  return FIELD[s.type] || "Text improved";
}
// What the client of SEO Pro sees after the answers: done / in work / next. Read from the real
// queue of the SEO assistant, nothing is shown as done before it is on the website.
export async function seoProgress(siteId: string, siteKey: string, plan: SeoPlan): Promise<SeoProgress | undefined> {
  if (!plan.result) return undefined;
  const [{ suggestions, settings }, project, level] = await Promise.all([readAssistant(siteId), readProject(siteId), seoLevel(siteId)]);
  const pageOf = (id?: string) => project.pages.find((p) => p.id === id && !p.deletedAt);
  const hrefOf = (id?: string) => {
    const page = pageOf(id)?.published;
    return page && pageHref(project, siteKey, page);
  };
  const planned = plan.result.planned.map((p, index) => ({ ...p, index, page: pageOf(p.pageId) }));
  const live = suggestions.filter((s) => s.status === "approved" && s.published && s.changes.length);
  const next = new Date();
  next.setUTCMonth(next.getUTCMonth() + 1, 1);
  return {
    done: [
      ...live.map((s) => ({
        title: s.pageTitle,
        at: s.decidedAt || s.createdAt,
        locale: s.locale,
        href: hrefOf(s.pageId),
        steps: s.changes.map((c) => ({ text: stepName(s, c), before: c.before, after: c.after })),
      })),
      ...planned
        .filter((p) => p.page?.published)
        .map((p) => ({ title: p.page!.published!.title, at: p.page!.published!.updatedAt, locale: p.locale, page: true, href: hrefOf(p.pageId), steps: [] })),
      ...(plan.result.addresses ?? []).map((a) => ({
        title: a.title,
        at: a.at,
        locale: a.locale,
        href: hrefOf(a.pageId),
        steps: [{ text: "New page address, the old one leads to it", before: a.from, after: a.to }],
      })),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    analysedAt: plan.analysedAt,
    suggested: plan.keywords.length,
    checking: suggestions.filter((s) => s.status === "pending" && s.changes.length).map((s) => ({ title: s.pageTitle, locale: s.locale })),
    pages: planned
      .filter((p) => !p.page?.published)
      .map((p) => ({ index: p.index, title: p.page?.title || p.title, locale: p.locale, draft: p.page?.slug, flags: p.page && p.flags, problem: p.problem })),
    working: isWorking(plan),
    addresses: level === "pro" ? addressIdeas(project, plan.keywords) : [],
    nextCheck: settings.monthly ? next.toISOString() : undefined,
  };
}
