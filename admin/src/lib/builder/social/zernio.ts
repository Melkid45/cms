import "server-only";
import { createHash } from "node:crypto";
import { StoreError } from "../server";
import { accountsStore, newState, publicBase, takeState, zernioEnabled } from "./accounts";
import type { PublishInput, PublishResult } from "./providers";
import { NETWORK_NAMES, NETWORKS, type Network } from "./shared";

// Zernio (docs.zernio.com, API v1): one key of ours, one Zernio profile per website, the client
// signs in to their own network on the network's page. On when ZERNIO_API_KEY is set; then it
// replaces our own Meta / TikTok apps. Every connected account costs money from the third one.
const API = () => (process.env.ZERNIO_API_URL || "https://zernio.com/api/v1").replace(/\/$/, "");

async function call<T>(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<T> {
  if (!zernioEnabled()) throw new StoreError("Connecting networks is not open yet.", 503);
  let response: Response;
  try {
    response = await fetch(API() + path, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${process.env.ZERNIO_API_KEY}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.key ? { "Idempotency-Key": init.key } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(55000),
    });
  } catch {
    throw new StoreError(
      init.key ? "The network did not answer. Look whether the post is there before you try again." : "The service did not answer. Please try again.",
      504,
    );
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } | string; message?: string };
  if (!response.ok) {
    const text = typeof data.error === "object" ? data.error?.message : data.error;
    // Key and billing problems are ours: the client gets a plain sentence, the log gets the reason.
    if ([401, 402, 403].includes(response.status)) {
      console.error(`Zernio ${response.status} ${path.split("?")[0]}: ${text || ""}`);
      throw new StoreError("This does not work right now. Our team has to look at it.", 502);
    }
    throw new StoreError(`The network refused: ${text || response.status}`, 502);
  }
  return data;
}

async function profileOf(site: { id: string; name: string }) {
  const saved = await accountsStore(site.id, (d) => d.zernio?.profileId, false);
  if (saved) return saved;
  const { profile } = await call<{ profile: { _id: string } }>("/profiles", { method: "POST", body: { name: `${site.name} (${site.id})` } });
  return accountsStore(site.id, (d) => {
    d.zernio ??= { profileId: profile._id, accounts: {} };
    return d.zernio.profileId;
  });
}
export async function startZernio(site: { id: string; name: string }, network: Network, from: string) {
  if (!publicBase()) throw new StoreError("Connecting networks is not open yet.", 503);
  const profileId = await profileOf(site);
  const state = await newState(site.id, `zernio:${network}`, from);
  const back = `${publicBase()}/api/builder/social/oauth/zernio/callback?${new URLSearchParams({ state })}`;
  const { authUrl } = await call<{ authUrl?: string }>(`/connect/${network}?${new URLSearchParams({ profileId, redirect_url: back })}`);
  if (!authUrl || !/^https?:\/\//.test(authUrl)) throw new StoreError("The network did not open. Please try again.", 502);
  return { url: authUrl, state };
}
export async function finishZernio(query: URLSearchParams, cookie?: string) {
  const { siteId, provider } = await takeState(query.get("state") || "", cookie, "zernio");
  const network = NETWORKS.find((n) => provider === `zernio:${n}`);
  if (!network) throw new StoreError("The sign-in link expired. Start again.", 400);
  if (query.get("error"))
    throw new StoreError(query.get("error") === "oauth_denied" ? "Cancelled." : (query.get("error_message") || `${NETWORK_NAMES[network]} could not be connected.`).slice(0, 300), 400);
  const profileId = await accountsStore(siteId, (d) => d.zernio?.profileId, false);
  if (!profileId) throw new StoreError("The sign-in link expired. Start again.", 400);
  // The address bar only names the account; Zernio confirms that it belongs to this website.
  const { accounts } = await call<{ accounts: { _id: string; platform: string; username?: string; displayName?: string }[] }>(
    `/accounts?${new URLSearchParams({ profileId })}`,
  );
  const account = accounts.find((a) => a._id === query.get("accountId") && a.platform === network);
  if (!account) throw new StoreError(`${NETWORK_NAMES[network]} could not be connected. Please try again.`, 400);
  // One account per network: the previous one would be paid for without use.
  for (const old of accounts.filter((a) => a.platform === network && a._id !== account._id))
    await call(`/accounts/${encodeURIComponent(old._id)}`, { method: "DELETE" }).catch(() => {});
  await accountsStore(siteId, (d) => {
    if (d.zernio) d.zernio.accounts[network] = { id: account._id, name: account.displayName || account.username || NETWORK_NAMES[network] };
  });
}
export async function disconnectZernio(siteId: string, network: Network) {
  const id = await accountsStore(siteId, (d) => d.zernio?.accounts[network]?.id, false);
  if (!id) return;
  await call(`/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
  await accountsStore(siteId, (d) => {
    delete d.zernio?.accounts[network];
  });
}

type Target = { platform: string; status?: string; platformPostId?: string; platformPostUrl?: string; error?: string; errorMessage?: string };
export async function publishZernio(network: Network, input: PublishInput): Promise<PublishResult> {
  const accountId = await accountsStore(input.siteId, (d) => d.zernio?.accounts[network]?.id, false);
  if (!accountId) throw new StoreError(`${NETWORK_NAMES[network]} is not connected.`, 409);
  const tiktok = network === "tiktok";
  const { post } = await call<{ post?: { _id: string; platforms?: Target[] } }>("/posts", {
    method: "POST",
    // The same attempt sent twice (double click, two jobs) is one post.
    key: createHash("sha256").update(`${input.siteId}:${network}:${input.attempt}`).digest("hex"),
    body: {
      content: tiktok ? input.title.slice(0, 90) : input.caption,
      mediaItems: input.images.slice(0, 10).map((url) => ({ url, type: "image" })),
      platforms: [{ platform: network, accountId }],
      publishNow: true,
      ...(tiktok
        ? {
            tiktokSettings: {
              media_type: "photo",
              description: input.caption.slice(0, 4000),
              privacy_level: "PUBLIC_TO_EVERYONE",
              allow_comment: true,
              auto_add_music: true,
              content_preview_confirmed: true,
              express_consent_given: true,
            },
          }
        : {}),
    },
  });
  // 207 is a success for fetch: the answer for the network decides.
  const result = post?.platforms?.find((p) => p.platform === network);
  if (!post || !result || result.status === "failed")
    throw new StoreError(`${NETWORK_NAMES[network]} refused: ${(result?.errorMessage || result?.error || "no reason given").slice(0, 300)}`, 502);
  return { externalId: result.platformPostId || post._id, url: /^https:\/\//.test(result.platformPostUrl || "") ? result.platformPostUrl : undefined };
}
