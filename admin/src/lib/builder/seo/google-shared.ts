// Google Search Console numbers in the SEO report (seo/google.ts). Client-safe.
export interface GoogleRow {
  phrase: string;
  clicks: number;
  shown: number;
  // Average place in the results, 1 = the first.
  place: number;
}
export type GoogleTotals = Omit<GoogleRow, "phrase">;
export interface GoogleNumbers {
  from: string;
  to: string;
  now: GoogleTotals;
  before: GoogleTotals;
  top: GoogleRow[];
  // The searches the client agreed on that people already find the website with.
  agreed: GoogleRow[];
  readAt: string;
}
export interface GoogleView {
  // off = no key on the server, waiting = no Search Console property for this website yet.
  state: "off" | "waiting" | "ok" | "error";
  numbers?: GoogleNumbers;
  // Only for the super admin: the list holds the properties of every client.
  admin?: { email: string; property?: string; properties: string[]; problem?: string };
}
