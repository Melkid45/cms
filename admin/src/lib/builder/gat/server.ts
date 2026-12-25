import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Identity } from "../access";
import { StoreError } from "../server";
import { storeBytes, updateMedia } from "../social/render";
import { storeVideo } from "../media";

// Generate Any Tool (AI photos for products). The secret key of each website lives only on the
// server: GAT_KEY_<SITE KEY> (e.g. GAT_KEY_ZCENA), service address GAT_API_URL.
// The browser gets a 1-hour widget token; finished images are copied into the media library.

export function gatBase() {
  const base = (process.env.GAT_API_URL || "").replace(/\/$/, "");
  return /^https?:\/\//.test(base) ? base : "";
}
const siteKeyEnv = (siteKey: string) => "GAT_KEY_" + siteKey.toUpperCase().replace(/[^A-Z0-9]/g, "_");
export const gatKey = (siteKey: string) => process.env[siteKeyEnv(siteKey)] || "";
export const gatEnabled = (siteKey: string) => !!(gatBase() && gatKey(siteKey));

export async function widgetToken(siteKey: string, identity: Identity) {
  if (!gatEnabled(siteKey)) throw new StoreError("AI photos are not connected for this website.", 404);
  const r = await fetch(`${gatBase()}/api/v1/widget-tokens`, {
    method: "POST",
    headers: { Authorization: `Bearer ${gatKey(siteKey)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ user: { id: identity.id, name: identity.name || identity.email } }),
    cache: "no-store",
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new StoreError(data?.error?.message || "AI photo service is unavailable.", 502);
  return { token: data.token as string, expiresAt: data.expiresAt as string };
}

// Copies a finished image into the media library. Only from the service address (no open proxy).
export async function importImage(siteId: string, url: string, name: string) {
  const base = gatBase();
  if (!base) throw new StoreError("AI photos are not connected.", 404);
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new StoreError("Invalid image address.");
  }
  if (target.origin !== new URL(base).origin) throw new StoreError("Images are accepted only from the AI photo service.");
  const r = await fetch(target, { cache: "no-store", redirect: "error" });
  if (!r.ok) throw new StoreError("The image link has expired. Generate again.", 410);
  // 2026-12-11: video results («live case» loops, clips) go to the media library as MP4, like uploaded background videos
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  if (type === "video/mp4") {
    const clean = name.replace(/[^\p{L}\p{N} _-]+/gu, " ").trim().slice(0, 80) || "ai-video";
    const file = new File([new Uint8Array(await r.arrayBuffer())], `${clean}.mp4`, { type });
    const { asset } = await storeVideo(file, siteId);
    await updateMedia(siteId, (media) => [asset, ...media]);
    return asset;
  }
  if (type.startsWith("video/") || type.startsWith("model/"))
    throw new StoreError("This file type can't be saved to the media library yet — download it with the link under the result.", 415);
  if (Number(r.headers.get("content-length")) > 20 * 1024 * 1024) throw new StoreError("Image is too large.");
  const bytes = Buffer.from(await r.arrayBuffer());
  // WebP keeps transparency (dish photos on a transparent background).
  const { data, info } = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .resize({ width: 4000, height: 4000, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer({ resolveWithObject: true });
  const id = randomUUID();
  const stored = await storeBytes(siteId, id, data);
  const clean = name.replace(/[^\p{L}\p{N} _-]+/gu, " ").trim().slice(0, 80) || "ai-photo";
  const asset = { id, name: `${clean}.webp`, url: stored, width: info.width, height: info.height, size: data.length, mime: "image/webp", alt: clean };
  await updateMedia(siteId, (media) => [asset, ...media]);
  return asset;
}

// The website's AI photo balance (its own account in the service) and a top-up there by card.
export async function gatCall(siteKey: string, identity: Identity, path: string, body?: unknown) {
  const { token } = await widgetToken(siteKey, identity);
  const r = await fetch(`${gatBase()}/api/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new StoreError("The AI photo service is unavailable. Please try again.", 502);
  return r.json();
}
export async function aiBalance(siteKey: string, identity: Identity) {
  const data = (await gatCall(siteKey, identity, "/balance")) as { availableCents: number; cardPayments?: boolean };
  return { balance: data.availableCents / 100, card: data.cardPayments === true };
}
// The payment page, or "" while the service does not take cards.
export async function aiCheckout(siteKey: string, identity: Identity, amount: number, back: string) {
  if (!(await aiBalance(siteKey, identity)).card) return "";
  const data = (await gatCall(siteKey, identity, "/payments/checkout", {
    amountCents: Math.round(amount * 100),
    successUrl: back,
    cancelUrl: back,
  })) as { url?: string };
  if (!data.url || !data.url.startsWith("https://")) throw new StoreError("The payment page did not open. Please try again.", 502);
  return data.url;
}
