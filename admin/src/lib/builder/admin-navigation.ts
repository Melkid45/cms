import type { Project } from "./types";
import type { Role } from "./access";

export const marketingPaths = [
  "/dashboard/marketing",
  "/dashboard/seo",
  "/dashboard/analytics",
  "/dashboard/social",
  "/dashboard/approvals",
];
export const isMarketingRoute = (path: string) =>
  marketingPaths.some((base) => path === base || path.startsWith(base + "/"));
export const navActive = (path: string, href: string, exact = false) =>
  href === "/dashboard/marketing"
    ? isMarketingRoute(path)
    : exact
      ? path === href
      : path === href || path.startsWith(href + "/");
export function marketingTabs(role: Role) {
  return [
    ...(role !== "client" ? [["seo", "SEO", "/dashboard/seo"]] : []),
    ["assistant", "SEO assistant", "/dashboard/seo/assistant"],
    ["analytics", "Analytics", "/dashboard/analytics"],
    ["social", "Social posts", "/dashboard/social"],
    ...(role !== "designer"
      ? [["approvals", "Approvals", "/dashboard/approvals"]]
      : []),
  ] as [string, string, string][];
}
export function shopInUse(
  project: Pick<Project, "store" | "pages">,
  productCount: number,
) {
  return !!(
    project.store?.enabled ||
    project.store?.catalog?.enabled ||
    productCount ||
    project.pages.some(
      (page) =>
        !page.deletedAt &&
        page.sections.some((section) => section.variant === "pricing-v24"),
    )
  );
}

export type NavigationFeatures = {
  shop: boolean;
  bookings: boolean;
  crm: boolean;
  onboarding: boolean;
};
export function clientModuleVisible(
  href: string,
  features: NavigationFeatures | null,
  path: string,
) {
  if (navActive(path, href)) return true;
  const key = (
    {
      "/dashboard/shop": "shop",
      "/dashboard/bookings": "bookings",
      "/dashboard/crm": "crm",
      "/dashboard/onboarding": "onboarding",
    } as Record<string, keyof NavigationFeatures>
  )[href];
  return key ? features?.[key] === true : true;
}
