import { authorizeWrite, errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite, readRegistry } from "@/lib/builder/sites";
import { buyPack, creditWallet, packCommand, packPurchase, pricesInput, readPacks, savePrices, stopPack } from "@/lib/builder/packs";
import { gatEnabled } from "@/lib/builder/gat/server";
import { after } from "next/server";
import { seoLevel, seoPack } from "@/lib/builder/seo/pack";
import { deepWork } from "@/lib/builder/seo/plan";
export const runtime = "nodejs";
export const maxDuration = 300;
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// Paid packages (BUILDER.md → Packages). GET: prices, this website's packages and the wallet
// (?all=1: every website, owner). POST: buy from the wallet. PATCH: switch on / off, add money to a
// wallet (owner). PUT: prices (owner).
async function everything() {
  const [packs, registry] = await Promise.all([readPacks(), readRegistry()]);
  return { ...packs, sites: registry.sites.map((s) => ({ id: s.id, name: s.name, companyId: s.companyId })) };
}
export async function GET(request: Request) {
  try {
    if (new URL(request.url).searchParams.get("all") === "1") {
      await authorizeWrite(request, true);
      return json(await everything());
    }
    const { site } = await authorizeSite(request);
    const { sitePacks, balances, ...rest } = await readPacks();
    const mine = Object.fromEntries(sitePacks.filter((p) => p.siteId === site.id).map((p) => [p.packId, p.status]));
    // SEO Pro may also be switched on without the wallet (Dashboard → SEO).
    if (await seoPack(site.id)) mine["seo-pack"] = "active";
    // AI photos are connected per website (its own Harbstone AI key); others never see them.
    return json({ ...rest, mine, balance: balances[site.companyId] ?? 0, aiPhotos: gatEnabled(site.key) });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = packPurchase.safeParse(await readJson(request, 1000));
    if (!body.success) throw new StoreError("Choose a package.");
    if (body.data.packId === "seo-pack" && (await seoPack(site.id))) throw new StoreError("This package is already on.", 409);
    if (body.data.packId === "seo-basic" && (await seoLevel(site.id))) throw new StoreError("Your SEO package already includes this.", 409);
    await buyPack(site, body.data.packId, body.data.setup, identity.name || identity.email);
    // From SEO Basic to SEO Pro: the agreed phrases stay, the deep work starts at once.
    if (body.data.packId === "seo-pack") after(() => deepWork(site.id, site.key).catch(() => {}));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(request: Request) {
  try {
    const identity = await authorizeWrite(request, true);
    const body = packCommand.safeParse(await readJson(request, 1000));
    if (!body.success) throw new StoreError("Check the website, the package and the amount.");
    const data = body.data;
    const site = (await readRegistry()).sites.find((s) => s.id === data.siteId);
    if (!site) throw new StoreError("Website not found.", 404);
    if (data.action === "activate") await buyPack(site, data.packId, data.setup, identity.name || "Harbstone");
    else if (data.action === "stop") await stopPack(site.id, data.packId);
    else await creditWallet(site.companyId, data.amount, data.text);
    return json(await everything());
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PUT(request: Request) {
  try {
    await authorizeWrite(request, true);
    const body = pricesInput.safeParse(await readJson(request, 2000));
    if (!body.success) throw new StoreError("Check the prices.");
    await savePrices(body.data);
    return json(await everything());
  } catch (e) {
    return errorResponse(e);
  }
}
