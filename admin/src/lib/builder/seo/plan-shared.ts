// SEO Pro plan: the client agrees on search phrases once, the system does the rest. Client-safe.
// Server logic: seo/plan.ts; API /api/builder/seo/plan; screen components/admin/seo-plan.tsx.
export interface PlanKeyword {
  id: string;
  locale: string;
  phrase: string;
  // Who searches this and why it fits the business (one sentence, English like the admin).
  why: string;
  intent: "buy" | "local" | "info";
  // The page that answers this search now, or the title of a page the website is missing.
  pageId?: string;
  newPage?: string;
  status: "pending" | "yes" | "no";
  // The client's remark and the phrase it replaced.
  comment?: string;
  replaced?: string;
  own?: boolean; // typed by the client
}
export interface AddressIdea {
  pageId: string;
  title: string;
  locale: string;
  from: string;
  to: string;
}
export interface PlanResult {
  at: string;
  improved: string[]; // titles of the pages whose search texts were changed
  waiting: number; // texts the studio checks first (unknown facts, promises, locked pages)
  planned: { locale: string; title: string; phrases: string[]; pageId?: string; flags?: string[]; problem?: string }[];
  // Changed addresses; the old ones redirect.
  addresses?: (AddressIdea & { at: string })[];
  // SEO Pro is writing pages right now (start time).
  workingSince?: string;
}
// The work after the answers, for the client (seo/progress.ts).
export interface SeoProgress {
  // One entry per finished page (or new page), with everything that was changed on it.
  done: { title: string; at: string; locale: string; page?: boolean; href?: string; steps: { text: string; before: string; after: string }[] }[];
  // The website was read and the searches were suggested.
  analysedAt?: string;
  suggested: number;
  checking: { title: string; locale: string }[];
  // Pages the website is missing: not written yet / a draft with our team.
  pages: { index: number; title: string; locale: string; draft?: string; flags?: string[]; problem?: string }[];
  working: boolean;
  // For the team: addresses that say little about the agreed searches.
  addresses: AddressIdea[];
  // Only when the monthly check is switched on for this website.
  nextCheck?: string;
}
export interface SeoPlan {
  status: "none" | "review" | "approved";
  analysedAt?: string;
  keywords: PlanKeyword[];
  approvedAt?: string;
  approvedBy?: string;
  result?: PlanResult;
}
// The free check before SEO Pro, in plain words (seo/website-check.ts).
export interface WebsiteCheck {
  pages: number;
  good: string[];
  improve: string[];
}
export const MIN_KEYWORDS = 3;
