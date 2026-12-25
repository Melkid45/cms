import "server-only";
import { createSign } from "node:crypto";

// Notifications of the Android app through Firebase (push.ts). CMS_FCM_KEY = the service account key
// of the Firebase project, the whole JSON file in base64. Without it the app cannot turn them on.
interface Key {
  project_id: string;
  client_email: string;
  private_key: string;
}
let known: { from: string; key: Key | null } | null = null;
function serviceKey() {
  const from = process.env.CMS_FCM_KEY?.trim() || "";
  if (known?.from !== from) {
    let key: Key | null = null;
    try {
      const value = JSON.parse(Buffer.from(from, "base64").toString("utf8")) as Key;
      if (/^[a-z0-9-]+$/.test(value.project_id) && value.client_email && value.private_key) key = value;
    } catch {}
    known = { from, key };
  }
  return known.key;
}
export const appPushReady = () => !!serviceKey();

let access: { token: string; until: number; email: string } | null = null;
async function accessToken(key: Key) {
  if (access && access.email === key.client_email && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claim = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: key.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const assertion = `${claim}.${createSign("RSA-SHA256").update(claim).sign(key.private_key, "base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Google sign-in ${response.status}`);
  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  access = { token: access_token, until: Date.now() + (expires_in - 300) * 1000, email: key.client_email };
  return access_token;
}

// "gone": the app was removed from the phone, the token is never used again.
export async function sendToApp(token: string, data: Record<string, string>, ttlSeconds: number): Promise<"sent" | "gone" | "failed"> {
  const key = serviceKey();
  if (!key) return "failed";
  try {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken(key)}`, "Content-Type": "application/json" },
      // Data only: the app draws the notification itself and opens the right screen (PushService.java).
      body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ttl: `${ttlSeconds}s` } } }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return "sent";
    if (response.status === 401) access = null;
    const text = await response.text();
    if (text.includes("UNREGISTERED")) return "gone";
    console.error("App notification", response.status);
  } catch (error) {
    console.error("App notification", error instanceof Error ? error.message : "failed");
  }
  return "failed";
}
