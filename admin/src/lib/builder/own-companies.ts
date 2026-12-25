import "server-only";
import { z } from "zod";
import { canAccessSite, type Identity } from "./access";
import { saveAccount } from "./accounts";
import { billingStore, walletAdd, walletBalance } from "./billing";
import { findCompany } from "./company-register";
import { notifyTeam } from "./notifications";
import { createOnboarding } from "./onboarding/actions";
import { orderForWebsite } from "./orders";
import { StoreError } from "./server";
import { createCompany, createSite, moveSite, readRegistry, type Company, type Registry } from "./sites";

// "My companies" of a client: adds a company (from the register by its number), gives it a new
// website or one of the own websites. The super admin may do the same with every company.
const MAX_COMPANIES = 20, MAX_SITES = 20, PER_DAY = 5;
const id = z.string().regex(/^[a-z0-9]{1,40}$/);
const name = z.string().trim().min(1).max(100);
const number = z.string().max(20);
export const companyAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("find"), number }).strict(),
  z.object({ action: z.literal("add"), name, number: number.optional() }).strict(),
  z.object({ action: z.literal("site"), companyId: id, name }).strict(),
  z.object({ action: z.literal("move"), companyId: id, siteId: id }).strict(),
]);

// Own = given to the account as a whole, or every website of it is open to the account.
export function ownCompanies(registry: Registry, identity: Identity): Company[] {
  if (identity.role === "super-admin") return registry.companies;
  return registry.companies.filter((company) => {
    if (identity.scope?.companies.includes(company.id)) return true;
    const sites = registry.sites.filter((site) => site.companyId === company.id);
    return sites.length > 0 && sites.every((site) => canAccessSite(identity, site));
  });
}
async function mine(identity: Identity, companyId: string) {
  const registry = await readRegistry();
  const own = ownCompanies(registry, identity);
  const company = own.find((item) => item.id === companyId);
  if (!company) throw new StoreError("Choose one of your companies.", 404);
  return { registry, own, company };
}
// The account keeps its companies even while they have no website.
async function keep(identity: Identity, companyIds: string[]) {
  if (identity.role !== "client") return;
  const scope = identity.scope ?? { companies: [], sites: [] };
  const companies = [...new Set([...scope.companies, ...companyIds])];
  if (companies.length !== scope.companies.length) await saveAccount({ id: identity.id, scope: { ...scope, companies } });
}
function limit(items: { createdBy?: string; createdAt: string }[], identity: Identity, max: number, what: string) {
  if (identity.role === "super-admin") return;
  const made = items.filter((item) => item.createdBy === identity.id);
  const today = new Date(Date.now() - 86_400_000).toISOString();
  if (made.length >= max || made.filter((item) => item.createdAt > today).length >= PER_DAY)
    throw new StoreError(`You have added many ${what} already. Write to us, and we will add more.`, 429);
}
const who = (identity: Identity) => identity.name || identity.email;

export async function addCompany(identity: Identity, input: { name: string; number?: string }) {
  const registry = await readRegistry();
  limit(registry.companies, identity, MAX_COMPANIES, "companies");
  // The register is asked again: the data must not come from the browser.
  const found = input.number ? await findCompany(input.number) : undefined;
  if (found && ownCompanies(registry, identity).some((company) => company.register?.number === found.number))
    throw new StoreError("You already have this company.", 409);
  const company = await createCompany({ name: input.name }, { createdBy: identity.id, register: found });
  await keep(identity, [company.id]);
  if (identity.role === "client")
    await notifyTeam({ kind: "client-company", title: `New company: ${company.name}`, text: `${who(identity)} added it${found ? `, No. ${found.number}` : ""}.`, href: "/dashboard/clients" });
  return company;
}
export async function addWebsite(identity: Identity, input: { companyId: string; name: string }) {
  const { registry, company } = await mine(identity, input.companyId);
  limit(registry.sites, identity, MAX_SITES, "websites");
  // Drafts only: the sample texts must not go live.
  const site = await createSite(input, { createdBy: identity.id, draft: true });
  // The questions that turn the sample into the client's own website.
  const order =
    identity.role === "client"
      ? await orderForWebsite({ companyId: company.id, siteId: site.id, accountId: identity.id, business: input.name, contact: { name: identity.name, email: identity.email, phone: "" }, register: company.register })
      : undefined;
  const { record } = await createOnboarding({ siteId: site.id, companyId: company.id, business: input.name, orderId: order?.id });
  if (order)
    await notifyTeam({ kind: "client-company", title: `New website: ${site.name}`, text: `${who(identity)} started a website for ${company.name}. Agree the package and hosting.`, href: `/dashboard/orders/${order.id}` });
  return { site, onboarding: record.id };
}
export async function moveWebsite(identity: Identity, input: { companyId: string; siteId: string }) {
  const { registry, own, company } = await mine(identity, input.companyId);
  const site = registry.sites.find((item) => item.id === input.siteId);
  if (!site || !canAccessSite(identity, site)) throw new StoreError("Choose one of your websites.", 404);
  const from = own.find((item) => item.id === site.companyId);
  if (!from) throw new StoreError("This website belongs to a company that is not yours.", 403);
  if (from.id === company.id) return site;
  // First the access, so that the person does not lose the website on the way.
  await keep(identity, [from.id, company.id]);
  const { site: moved, left } = await moveSite(site.id, from.id, company.id);
  await billingStore((data) => {
    // Next payments belong to the new company; invoices already written stay as they are.
    for (const item of [...data.subscriptions, ...(data.sitePacks ?? [])]) if (item.siteId === site.id) item.companyId = company.id;
    // The wallet is opened through a website: the money of a company left without one goes along.
    const rest = left ? 0 : walletBalance(data, from.id);
    if (rest > 0) {
      walletAdd(data, from.id, -rest, `Moved to ${company.name}`);
      walletAdd(data, company.id, rest, `Moved from ${from.name}`);
    }
  });
  if (identity.role === "client")
    await notifyTeam({ kind: "client-company", title: `${site.name} moved to ${company.name}`, text: `${who(identity)} moved it from ${from.name}.`, href: "/dashboard/clients" });
  return moved;
}
