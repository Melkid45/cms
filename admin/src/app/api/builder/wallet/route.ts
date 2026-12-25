import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { cancelTopUp, readWallet, requestTopUp, walletInput } from "@/lib/builder/packs";
import { aiBalance, aiCheckout, gatEnabled } from "@/lib/builder/gat/server";
export const runtime = "nodejs";
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// The client's wallet (BUILDER.md → Wallet). GET ?view=balance is the short form for the menu.
// POST topup / cancel. AI photos have their own balance in Harbstone AI: only websites with a key.
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const wallet = await readWallet(site.companyId);
    if (new URL(request.url).searchParams.get("view") === "balance") return json({ balance: wallet.balance });
    const ai = gatEnabled(site.key) ? await aiBalance(site.key, identity).catch(() => null) : null;
    return json({ ...wallet, ai: ai && { balance: ai.balance } });
  } catch (e) {    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = walletInput.safeParse(await readJson(request, 1000));
    if (!body.success) throw new StoreError("Enter an amount from €5 to €2,000.");
    const data = body.data;
    if (data.action === "cancel") await cancelTopUp(site.companyId, data.id);
    else {
      if (data.target === "ai") {
        if (!gatEnabled(site.key)) throw new StoreError("AI photos are not connected for this website.", 404);
        // Paid by card inside Harbstone AI as soon as that service takes cards.
        const url = await aiCheckout(site.key, identity, data.amount, request.headers.get("referer") || "");
        if (url) return json({ url });
      }
      await requestTopUp(site, data.amount, data.target, identity.name || identity.email);
    }
    return json(await readWallet(site.companyId));
  } catch (e) {
    return errorResponse(e);
  }
}
