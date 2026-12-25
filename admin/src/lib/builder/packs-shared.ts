// Paid monthly packages of a website (Vova, 2026-12-23), paid from the client's wallet: one setup
// fee, then every month. Client-safe. Server logic: packs.ts; API /api/builder/packs and /wallet.
export const PACKS = {
  "seo-basic": {
    name: "SEO Basic",
    text: "The first step to be found in Google.",
    points: ["Search phrases chosen for your business", "You only say yes or no", "Titles and descriptions of your pages rewritten for these searches"],
    start: "/dashboard/seo/plan",
    href: "/dashboard/seo/plan",
  },
  "seo-pack": {
    name: "SEO Pro",
    text: "Deep work on your website for Google and AI search.",
    points: ["Everything from SEO Basic", "New pages for the searches you have no page for", "Better page addresses, the old ones lead to the new ones", "Questions and answers, photo descriptions, links between pages", "A report of every step"],
    start: "/dashboard/seo/plan",
    href: "/dashboard/seo/plan",
  },
  autopost: {
    name: "Autoposting",
    text: "Your posts go out by themselves.",
    points: ["We prepare the posts from your website", "You only say yes or no", "They go out on the days you choose", "You see what went out and what comes next"],
    start: "/dashboard/plans/autopost",
    href: "/dashboard/social/auto",
  },
} as const;
export type PackId = keyof typeof PACKS;
// Paid once: no monthly price and no choice of who does it.
export const PAID_ONCE: PackId[] = ["seo-basic"];
export const PACK_IDS = Object.keys(PACKS) as PackId[];
export interface PackPrice {
  // The client sets it up alone / our team does everything.
  setupFee: number;
  fullSetup: number;
  monthly: number;
}
export interface PackPrices {
  prices: Record<PackId, PackPrice>;
  // False until the owner saves real prices: screens mark them as examples.
  confirmed: boolean;
}
export const EXAMPLE_PRICES: PackPrices = {
  prices: {
    "seo-basic": { setupFee: 49, fullSetup: 49, monthly: 0 },
    "seo-pack": { setupFee: 90, fullSetup: 400, monthly: 49 },
    autopost: { setupFee: 90, fullSetup: 400, monthly: 29 },
  },
  confirmed: false,
};
export type PackSetup = "self" | "full";
export const SETUPS: Record<PackSetup, { name: string; text: string }> = {
  self: { name: "I do it myself", text: "A few simple questions" },
  full: { name: "Do it for me", text: "Our team does everything" },
};
export const setupPrice = (price: PackPrice, setup: PackSetup = "self") => (setup === "full" ? price.fullSetup : price.setupFee);
// Prepaid: active while the paid month lasts, paused when the wallet had no money for the next one.
export type PackStatus = "active" | "paused";
export interface SitePack {
  siteId: string;
  companyId: string;
  packId: PackId;
  status: PackStatus;
  setup: PackSetup;
  // The price agreed when it was bought; later price changes do not touch it.
  price: PackPrice;
  startedAt: string;
  paidUntil: string;
}
export const packOn = (pack: SitePack) => pack.status === "active" && pack.paidUntil > new Date().toISOString();

// The wallet of a client (company): money comes in with a paid top-up, packages take it out.
export interface WalletEntry {
  id: string;
  at: string;
  amount: number;
  text: string;
  invoiceId?: string;
}
export const TOP_UPS = [20, 50, 100, 200];
export const TOP_UP = { min: 5, max: 2000 };
export const euro = (value: number) =>
  `€${value.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
