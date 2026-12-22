import assert from "node:assert/strict";
import { navActive, marketingTabs, clientModuleVisible, shopInUse } from "../src/lib/builder/admin-navigation.ts";
import { clientRoute, designerRoute } from "../src/lib/builder/access.ts";
for (const path of ["/dashboard/seo", "/dashboard/seo/assistant", "/dashboard/social", "/dashboard/analytics", "/dashboard/approvals"]) assert(navActive(path, "/dashboard/marketing"), path);
assert(!navActive("/dashboard/social-other", "/dashboard/marketing"));
assert(!navActive("/dashboard/shop-orders", "/dashboard/shop"));
assert(navActive("/dashboard/shop/products/new", "/dashboard/shop"));
for (const role of ["super-admin", "designer", "client"]) {
  const allowed = role === "client" ? clientRoute : designerRoute;
  if (role !== "super-admin") for (const [, , path] of marketingTabs(role)) assert(allowed(path), `${role}: ${path}`);
  assert(role === "client" ? clientRoute("/dashboard/marketing") : designerRoute("/dashboard/marketing"));
}
assert(!marketingTabs("client").some(([, , path]) => path === "/dashboard/seo"));
assert(!marketingTabs("designer").some(([, , path]) => path === "/dashboard/approvals"));
const off = { shop: false, bookings: false, crm: false, onboarding: false };
for (const path of ["/dashboard/shop", "/dashboard/bookings", "/dashboard/crm", "/dashboard/onboarding"]) {
  assert(!clientModuleVisible(path, off, "/dashboard/pages"));
  assert(clientModuleVisible(path, off, path), "Current module remains reachable");
}
assert(clientModuleVisible("/dashboard/shop", { ...off, shop: true }, "/dashboard/pages"));
assert(clientModuleVisible("/dashboard/submissions", null, "/dashboard/pages"));
assert(!shopInUse({ pages: [] }, 0));
assert(shopInUse({ pages: [] }, 1));
assert(shopInUse({ pages: [], store: { enabled: true } }, 0));
assert(shopInUse({ pages: [{ sections: [{ variant: "pricing-v24" }] }] }, 0));
assert(!shopInUse({ pages: [{ deletedAt: "2026-01-01", sections: [{ variant: "pricing-v24" }] }] }, 0));
console.log("PASS admin navigation: role tabs, active routes, optional modules, configured shops");
