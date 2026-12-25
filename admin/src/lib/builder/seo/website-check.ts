import "server-only";
import type { Project } from "../types";
import { auditSite } from "./audit";
import type { WebsiteCheck } from "./plan-shared";
// The free check before SEO Pro: the technical audit (audit.ts) in words a business owner understands.
// Only things found on the website, no promises about positions in Google.
const PLAIN: Record<string, { bad: (n: number) => string; good: string }> = {
  title: { bad: (n) => `${pages(n)} should have a clearer title in Google`, good: "Every page has a clear title for Google" },
  description: { bad: (n) => `${pages(n)} should have a better description in Google`, good: "Every page has a good description for Google" },
  "duplicate-title": { bad: (n) => `${pages(n)} share the same title, so Google mixes them up`, good: "" },
  words: { bad: (n) => `${pages(n)} say very little about what you do`, good: "There is enough text for Google to understand your business" },
  alt: { bad: (n) => `${pages(n)} have photos without a description, Google cannot see them`, good: "Your photos are described for Google" },
  links: { bad: (n) => `${pages(n)} have a link that leads nowhere`, good: "All links work" },
};
const pages = (n: number) => (n === 1 ? "1 page" : `${n} pages`);
export function checkWebsite(project: Project, siteKey: string): WebsiteCheck {
  const audits = auditSite(project, siteKey).filter((a) => a.published);
  const improve: string[] = [];
  const good: string[] = [];
  for (const [id, text] of Object.entries(PLAIN)) {
    const failed = audits.filter((a) => a.checks.some((c) => c.id === id && c.status !== "ok")).length;
    if (failed) improve.push(text.bad(failed));
    else if (text.good && audits.length) good.push(text.good);
  }
  return { pages: audits.length, good, improve };
}
