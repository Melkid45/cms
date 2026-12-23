import type { CmsPage, Project, Section } from "./types";

// Blocks that stand on every page with the same content: chat, sign-in, search, a contact panel
// (Vova, 2026-12-24). They are changed once in Settings → On every page, not on each page.
// Found by the content itself, so it works for any website without a setting.
const MIN_PAGES = 3;
const contentOf = (s: Section) => JSON.stringify([s.values, s.collections, s.form, s.formId]);

export function sharedBlocks(project: Project, locale: string): Section[] {
  const pages = project.pages.filter((p) => !p.deletedAt && p.locale === locale);
  if (pages.length < MIN_PAGES) return [];
  const seen = new Map<string, Section[]>();
  for (const page of pages)
    for (const section of page.sections)
      if (!section.hidden) seen.set(section.variant, [...(seen.get(section.variant) || []), section]);
  return [...seen.values()]
    .filter((sections) => sections.length >= pages.length * 0.9 && new Set(sections.map(contentOf)).size === 1)
    .map((sections) => sections[0]);
}

// The same block on every page of the language, in the draft and on the live website.
export function withSharedBlock(project: Project, locale: string, before: Section, patch: Pick<Section, "values" | "collections">): CmsPage[] {
  const old = contentOf(before);
  const change = (sections: Section[]) =>
    sections.map((s) => (s.variant === before.variant && contentOf(s) === old ? { ...s, ...patch } : s));
  return project.pages.map((page) =>
    page.locale !== locale || page.deletedAt
      ? page
      : {
          ...page,
          sections: change(page.sections),
          ...(page.published ? { published: { ...page.published, sections: change(page.published.sections) } } : {}),
        },
  );
}
