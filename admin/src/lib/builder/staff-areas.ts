// Staff of a client: accounts with role "client" and a list of areas (ACCESS.md → Staff).
// The rules are "closed unless listed": a new screen or API stays closed for staff until it is
// added here. Used by the server for every request (authorizeWrite) and by the menu.
export const STAFF_AREAS = ["orders", "delivery", "catalog", "messages", "customers", "website", "social", "seo"] as const;
export type StaffArea = (typeof STAFF_AREAS)[number];
export const AREA_TEXT: Record<StaffArea, { name: string; text: string }> = {
  orders: { name: "Orders", text: "All orders, steps, documents, delivery prices, bookings" },
  delivery: { name: "Courier", text: "Only orders to deliver: address, map, signature, own history" },
  catalog: { name: "Catalog", text: "Products, prices and photos" },
  messages: { name: "Messages", text: "Enquiries and chat with visitors" },
  customers: { name: "Customers", text: "Contacts, deals and tasks" },
  website: { name: "Website", text: "Texts and pictures of the pages" },
  social: { name: "Social networks", text: "Prepare, plan and publish posts" },
  seo: { name: "SEO", text: "Search phrases, texts in Google, visitor numbers" },
};
const screens: Record<StaffArea, string[]> = {
  orders: ["/dashboard/shop-orders", "/dashboard/bookings", "/dashboard/shop-delivery", "/dashboard/order-steps"],
  delivery: ["/dashboard/deliveries"],
  catalog: ["/dashboard/catalog"],
  messages: ["/dashboard/submissions", "/dashboard/chat"],
  customers: ["/dashboard/crm"],
  website: ["/dashboard/pages"],
  social: ["/dashboard/social"],
  seo: ["/dashboard/seo/plan", "/dashboard/seo/texts", "/dashboard/seo/assistant", "/dashboard/analytics"],
};
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
export function staffRoute(path: string, areas: readonly StaffArea[]) {
  if (path === "/dashboard/app") return true;
  // Creating pages and autoposting (paid) stay with the client.
  if (path === "/dashboard/pages/new" || path === "/dashboard/social/auto") return false;
  return areas.some((area) => screens[area]?.some((base) => under(path, base)));
}
export const staffHome = (areas: readonly StaffArea[]) => STAFF_AREAS.filter((a) => areas.includes(a)).map((a) => screens[a][0])[0] ?? "/dashboard/app";

const READ = ["GET", "HEAD"];
// exact: without the addresses below it; read: only reading.
interface Rule {
  base: string;
  exact?: boolean;
  areas: readonly StaffArea[] | "any";
  read?: boolean;
}
const rules: Rule[] = [
  // The website document: every screen reads it, only "website" saves it.
  { base: "/api/builder", exact: true, areas: "any", read: true },
  { base: "/api/builder", exact: true, areas: ["website"] },
  { base: "/api/builder/sites", areas: "any", read: true },
  // Own password, own phone, own notifications.
  { base: "/api/builder/password", areas: "any" },
  { base: "/api/builder/push", areas: "any" },
  { base: "/api/builder/notifications", areas: "any" },
  { base: "/api/builder/media", exact: true, areas: ["website", "catalog", "social"] },
  { base: "/api/builder/shop-orders", areas: ["orders"] },
  { base: "/api/builder/order-flow", areas: ["orders"] },
  { base: "/api/builder/whatsapp", areas: ["orders"] },
  { base: "/api/builder/shop-delivery", areas: ["orders"] },
  { base: "/api/builder/delivery-plan", areas: ["orders"] },
  { base: "/api/builder/bookings", areas: ["orders"] },
  { base: "/api/builder/deliveries", areas: ["delivery"] },
  { base: "/api/builder/catalog", areas: ["catalog"] },
  { base: "/api/builder/submissions", areas: ["messages"] },
  { base: "/api/builder/chat", areas: ["messages"] },
  { base: "/api/builder/crm", areas: ["customers"] },
  { base: "/api/builder/social", exact: true, areas: ["social"] },
  { base: "/api/builder/social/render", areas: ["social"] },
  { base: "/api/builder/social/caption", areas: ["social"] },
  { base: "/api/builder/seo", areas: ["seo"] },
  { base: "/api/builder/analytics", areas: ["seo"] },
];
export const staffApi = (path: string, method: string, areas: readonly StaffArea[]) => {
  const clean = path.replace(/\/+$/, "");
  return rules.some(
    (rule) =>
      (rule.exact ? clean === rule.base : under(clean, rule.base)) &&
      (!rule.read || READ.includes(method)) &&
      (rule.areas === "any" || rule.areas.some((a) => areas.includes(a))),
  );
};
