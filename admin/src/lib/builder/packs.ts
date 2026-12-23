import "server-only";
import { z } from "zod";
import { billingStore, invoice, readBilling, syncPacks, walletAdd, walletBalance } from "./billing";
import { StoreError } from "./server";
import { notifyTeam } from "./notifications";
import { EXAMPLE_PRICES, euro, PACK_IDS, PACKS, packOn, PAID_ONCE, setupPrice, TOP_UP, type PackId, type PackPrices, type PackSetup } from "./packs-shared";

// Everything is prepaid from the client's wallet. Buying takes the setup fee and the first month;
// renewals are taken by syncPacks() in billing.ts.
type SiteRef = { id: string; companyId: string; name: string };
const DAY = 86400000;
// A month that has just ended is renewed (or paused) at once, not only by the nightly job.
async function currentBilling() {
  const billing = await readBilling();
  if (!billing.sitePacks?.some((p) => p.status === "active" && !packOn(p))) return billing;
  await billingStore((data) => syncPacks(data));
  return readBilling();
}
export async function packActive(siteId: string, packId: PackId) {
  const billing = await currentBilling();
  return !!billing.sitePacks?.some((p) => p.siteId === siteId && p.packId === packId && packOn(p));
}
// "Do it for me": the client is not asked anything, our team sets the package up.
export async function packDoneForClient(siteId: string, packId: PackId) {
  const billing = await readBilling();
  return !!billing.sitePacks?.some((p) => p.siteId === siteId && p.packId === packId && p.setup === "full");
}
// Prices saved before a package existed get its example price.
const pricesOf = (billing: { packPrices?: PackPrices }): PackPrices =>
  billing.packPrices ? { ...billing.packPrices, prices: { ...EXAMPLE_PRICES.prices, ...billing.packPrices.prices } } : EXAMPLE_PRICES;
export async function readPacks() {
  const billing = await currentBilling();
  return {
    ...pricesOf(billing),
    sitePacks: billing.sitePacks ?? [],
    balances: Object.fromEntries(Object.keys(billing.wallets ?? {}).map((id) => [id, walletBalance(billing, id)])),
  };
}
const packId = z.enum(PACK_IDS as [PackId, ...PackId[]]);
const setup = z.enum(["self", "full"]);
const siteId = z.string().regex(/^[a-z0-9]{1,40}$/);
export const packPurchase = z.object({ packId, setup }).strict();
export const packCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("activate"), siteId, packId, setup }).strict(),
  z.object({ action: z.literal("stop"), siteId, packId }).strict(),
  z.object({ action: z.literal("credit"), siteId, amount: z.number().min(-100000).max(100000), text: z.string().trim().max(120) }).strict(),
]);
const price = z
  .object({ setupFee: z.number().min(0).max(100000), fullSetup: z.number().min(0).max(100000), monthly: z.number().min(0).max(10000) })
  .strict();
export const pricesInput = z.object({ "seo-basic": price, "seo-pack": price, autopost: price }).strict();
export const walletInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("topup"), amount: z.number().min(TOP_UP.min).max(TOP_UP.max), target: z.enum(["wallet", "ai"]) }).strict(),
  z.object({ action: z.literal("cancel"), id: z.string().max(80) }).strict(),
]);
const cents = (value: number) => Math.round(value * 100) / 100;

export async function buyPack(site: SiteRef, id: PackId, choice: PackSetup, by: string) {
  await billingStore((data) => {
    data.sitePacks ??= [];
    const current = data.sitePacks.find((p) => p.siteId === site.id && p.packId === id);
    if (current)
      throw new StoreError(packOn(current) ? "This package is already on." : "This package is paused. Top up your wallet and it goes on by itself.", 409);
    const agreed = pricesOf(data).prices[id];
    const fee = setupPrice(agreed, choice);
    const missing = cents(fee + agreed.monthly - walletBalance(data, site.companyId));
    if (missing > 0) throw new StoreError(`Top up ${euro(missing)} more to start.`, 402);
    if (fee) walletAdd(data, site.companyId, -fee, `${PACKS[id].name}${PAID_ONCE.includes(id) ? "" : ": setup"}${choice === "full" ? " by our team" : ""} (${site.name})`);
    if (agreed.monthly) walletAdd(data, site.companyId, -agreed.monthly, `${PACKS[id].name}: 1 month (${site.name})`);
    const now = new Date();
    const end = new Date(now);
    end.setUTCMonth(end.getUTCMonth() + 1);
    data.sitePacks.push({
      siteId: site.id,
      companyId: site.companyId,
      packId: id,
      status: "active",
      setup: choice,
      price: agreed,
      startedAt: now.toISOString(),
      paidUntil: PAID_ONCE.includes(id) ? "9999-12-31T00:00:00.000Z" : end.toISOString(),
    });
  });
  await notifyTeam({
    kind: "pack-request",
    title: `${PACKS[id].name} bought: ${site.name}`,
    text: choice === "full" ? `${by} paid for the setup by our team. Set it up for them.` : `${by} sets it up alone.`,
    href: PACKS[id].href,
  }).catch(() => {});
}
export const stopPack = (site: string, id: PackId) =>
  billingStore((data) => {
    const packs = data.sitePacks ?? [];
    const left = packs.filter((p) => !(p.siteId === site && p.packId === id));
    if (left.length === packs.length) throw new StoreError("This package is not on.", 404);
    data.sitePacks = left;
  });
// The owner adds money received another way, or corrects the wallet.
export const creditWallet = (companyId: string, amount: number, text: string) =>
  billingStore((data) => {
    if (!cents(amount)) throw new StoreError("Enter an amount.");
    walletAdd(data, companyId, cents(amount), text || (amount > 0 ? "Added by Harbstone" : "Corrected by Harbstone"));
  });
export const savePrices = (prices: PackPrices["prices"]) =>
  billingStore((data) => {
    data.packPrices = { prices, confirmed: true };
  });

export async function readWallet(companyId: string) {
  const billing = await readBilling();
  return {
    balance: walletBalance(billing, companyId),
    entries: (billing.wallets?.[companyId] ?? []).slice(-30).reverse(),
    waiting: billing.invoices
      .filter((i) => i.kind === "topup" && i.companyId === companyId && i.status === "open")
      .map(({ id, number, amount, target }) => ({ id, number, amount, target: target ?? "wallet" })),
  };
}
// Until card payments are connected a top-up is an invoice: the money is in the wallet once it is paid.
export async function requestTopUp(site: SiteRef, amount: number, target: "wallet" | "ai", by: string) {
  const item = await billingStore((data) => {
    if (data.invoices.filter((i) => i.kind === "topup" && i.companyId === site.companyId && i.status === "open").length >= 5)
      throw new StoreError("You already have several unpaid top-ups. Pay or cancel one first.", 409);
    return invoice(data, {
      companyId: site.companyId,
      siteId: site.id,
      kind: "topup",
      target,
      description: target === "ai" ? "Top-up: AI photos (add the amount in Harbstone AI too)" : "Wallet top-up",
      amount: cents(amount),
      dueAt: new Date(Date.now() + 14 * DAY).toISOString(),
    });
  });
  await notifyTeam({
    kind: "pack-request",
    title: `Top-up ${euro(item.amount)}: ${site.name}`,
    text: `${by} wants to top up. Mark invoice ${item.number} as paid when the money arrives.`,
    href: "/dashboard/billing",
  }).catch(() => {});
}
export const cancelTopUp = (companyId: string, id: string) =>
  billingStore((data) => {
    const item = data.invoices.find((i) => i.id === id && i.companyId === companyId && i.kind === "topup" && i.status === "open");
    if (!item) throw new StoreError("This top-up is no longer open.", 404);
    item.status = "void";
  });
