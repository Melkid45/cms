import { errorResponse, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { packActive } from "@/lib/builder/packs";
import { backTo, publicBase, STATE_COOKIE, startOAuth } from "@/lib/builder/social/accounts";
import { NETWORKS } from "@/lib/builder/social/shared";
import { startZernio } from "@/lib/builder/social/zernio";

export const runtime = "nodejs";

// Anyone with access to the website (its client too) starts connecting Facebook/Instagram ("meta") or TikTok for the selected
// website: redirect to the network's consent screen with a single-use state.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const query = new URL(request.url).searchParams;
  const from = query.get("back") || "settings";
  try {
    const { provider } = await params;
    const network = NETWORKS.find((n) => n === query.get("network"));
    if (provider === "zernio" ? !network : provider !== "meta" && provider !== "tiktok")
      throw new StoreError("Unknown network.", 404);
    const { site, identity } = await authorizeSite(request);
    // Every connected account is paid by us, so for clients it belongs to the package.
    if (identity.role === "client" && !(await packActive(site.id, "autopost")))
      throw new StoreError("Connected networks are part of Autoposting. You can post by hand for free.", 402);
    const { url, state } = network && provider === "zernio" ? await startZernio(site, network, from) : await startOAuth(site.id, provider as "meta", from);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // Lax: sent back on the network's top-level redirect to the callback.
        "Set-Cookie": `${STATE_COOKIE}=${state}; Path=/api/builder/social/oauth; Max-Age=600; HttpOnly; SameSite=Lax; Secure`,
      },
    });
  } catch (error) {
    // The browser is on this address: a person sees the screen again, not a line of JSON.
    if (publicBase() && error instanceof StoreError && ![401, 403].includes(error.status))
      return new Response(null, { status: 302, headers: { Location: backTo(`${from}_`, error.message) } });
    return errorResponse(error);
  }
}
