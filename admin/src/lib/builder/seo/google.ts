import "server-only";
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { withDoc } from "../doc-store";
import { primaryDomain } from "../domains/store";
import { StoreError } from "../server";
import { readPlan } from "./plan";
import type { GoogleNumbers, GoogleRow, GoogleTotals, GoogleView } from "./google-shared";

// Google Search Console (API v3, read only) through one service account of ours: the owner of a
// property adds its email as a user in Search Console. Key: GOOGLE_SEARCH_KEY_FILE (path to the
// JSON file) or GOOGLE_SEARCH_KEY (the JSON itself, for hosting without files).
const API = () => (process.env.GOOGLE_SEARCH_API_URL || "https://www.googleapis.com/webmasters/v3").replace(/\/$/, "");
const configured = () => !!(process.env.GOOGLE_SEARCH_KEY_FILE || process.env.GOOGLE_SEARCH_KEY);
const FRESH = 12 * 3600_000;
const RETRY = 10 * 60_000;
const DAYS = 28;

type Doc = { property?: string; numbers?: GoogleNumbers };
const store = <T>(siteId: string, fn: (doc: Doc) => T, write = true) =>
  withDoc<Doc, T>(`seo-google:${siteId}`, () => ({}), fn, write);

type Key = { client_email: string; private_key: string; token_uri: string };
// The original error may quote the key, so it is never passed on.
const badKey = () => new StoreError("The Google key cannot be read. It must be the JSON file of a service account.", 503);
async function readKey(): Promise<Key> {
  try {
    const file = process.env.GOOGLE_SEARCH_KEY_FILE;
    const key = JSON.parse(file ? await readFile(/* turbopackIgnore: true */ file, "utf8") : process.env.GOOGLE_SEARCH_KEY || "");
    if (!key.client_email || !key.private_key) throw badKey();
    return { client_email: key.client_email, private_key: key.private_key, token_uri: key.token_uri || "https://oauth2.googleapis.com/token" };
  } catch {
    throw badKey();
  }
}
async function request<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new StoreError("Google did not answer.", 504);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = data?.error?.message || data?.error_description || data?.error || response.status;
    throw new StoreError(`Google refused: ${String(reason).slice(0, 300)}`, 502);
  }
  return data as T;
}
let token: { email: string; value: string; until: number } | undefined;
async function accessToken(key: Key) {
  if (token?.email === key.client_email && token.until > Date.now()) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: key.token_uri,
    iat: now,
    exp: now + 3600,
  };
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  let signature: string;
  try {
    signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  } catch {
    throw badKey();
  }
  const data = await request<{ access_token: string; expires_in: number }>(key.token_uri, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
  });
  token = { email: key.client_email, value: data.access_token, until: Date.now() + (data.expires_in - 120) * 1000 };
  return token.value;
}
async function readProperties(key: Key) {
  const data = await request<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(`${API()}/sites`, {
    headers: { Authorization: `Bearer ${await accessToken(key)}` },
  });
  return (data.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl);
}
// Automatically only the website's own verified domain, exactly: a subdomain must not open the
// numbers of the whole domain. Anything else is chosen by the super admin.
function propertyOf(domain: string | null, list: string[]) {
  if (!domain) return undefined;
  const bare = domain.replace(/^www\./, "");
  return [`sc-domain:${bare}`, `https://${domain}/`, `https://www.${bare}/`, `https://${bare}/`].find((p) => list.includes(p));
}

const day = (back: number) => new Date(Date.now() - back * 86400_000).toISOString().slice(0, 10);
type ApiRow = { keys?: string[]; clicks: number; impressions: number; position: number };
async function query(key: Key, property: string, body: object) {
  const data = await request<{ rows?: ApiRow[] }>(`${API()}/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(key)}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return data.rows ?? [];
}
const numbersOf = (row?: ApiRow): GoogleTotals => ({ clicks: row?.clicks ?? 0, shown: row?.impressions ?? 0, place: row?.position ?? 0 });
async function readNumbers(key: Key, property: string, agreed: string[]): Promise<GoogleNumbers> {
  // The last days are not complete at Google yet; they would look like a drop.
  const to = day(3);
  const from = day(3 + DAYS - 1);
  await accessToken(key);
  const [now, before, phrases] = await Promise.all([
    query(key, property, { startDate: from, endDate: to }),
    query(key, property, { startDate: day(3 + DAYS * 2 - 1), endDate: day(3 + DAYS) }),
    query(key, property, { startDate: from, endDate: to, dimensions: ["query"], rowLimit: 5000 }),
  ]);
  const rows: GoogleRow[] = phrases.map((r) => ({ phrase: r.keys?.[0] ?? "", ...numbersOf(r) }));
  const wanted = new Set(agreed.map((p) => p.toLowerCase()));
  return {
    from,
    to,
    now: numbersOf(now[0]),
    before: numbersOf(before[0]),
    top: [...rows].sort((a, b) => b.clicks - a.clicks || b.shown - a.shown).slice(0, 10),
    agreed: rows.filter((r) => wanted.has(r.phrase.toLowerCase())).sort((a, b) => a.place - b.place).slice(0, 50),
    readAt: new Date().toISOString(),
  };
}

// One reading per property at a time; after a failure Google is asked again in ten minutes.
const running = new Map<string, Promise<GoogleNumbers>>();
const failed = new Map<string, { at: number; error: StoreError }>();
function refresh(siteId: string, key: Key, property: string) {
  const id = `${siteId} ${property}`;
  const last = failed.get(id);
  if (last && Date.now() - last.at < RETRY) throw last.error;
  const active = running.get(id);
  if (active) return active;
  const job = (async () => {
    try {
      const plan = await readPlan(siteId);
      const numbers = await readNumbers(key, property, plan.keywords.filter((k) => k.status === "yes").map((k) => k.phrase));
      failed.delete(id);
      await store(siteId, (doc) => {
        // The property may have been changed while Google was answering.
        if (doc.property === property) doc.numbers = numbers;
      });
      return numbers;
    } catch (e) {
      if (e instanceof StoreError) failed.set(id, { at: Date.now(), error: e });
      throw e;
    } finally {
      running.delete(id);
    }
  })();
  running.set(id, job);
  return job;
}
export async function googleView(siteId: string, admin: boolean): Promise<GoogleView> {
  if (!configured()) return { state: "off" };
  let { property, numbers } = await store(siteId, (doc) => ({ ...doc }), false);
  let properties: string[] = [];
  let email = "";
  let problem: string | undefined;
  try {
    const fresh = !!numbers && Date.now() - Date.parse(numbers.readAt) < FRESH;
    if (admin || !property || !fresh) {
      const key = await readKey();
      email = key.client_email;
      if (admin || !property) properties = await readProperties(key);
      if (!property) {
        const found = propertyOf(await primaryDomain(siteId), properties);
        if (found) property = await store(siteId, (doc) => (doc.property ??= found));
      }
      if (property && !fresh) numbers = await refresh(siteId, key, property);
    }
  } catch (e) {
    problem = e instanceof StoreError ? e.message : "Google did not answer.";
    console.error(`Search Console ${siteId}: ${problem}`);
  }
  return {
    // Older numbers stay on the screen with their dates while Google does not answer.
    state: numbers ? "ok" : problem ? "error" : "waiting",
    numbers,
    ...(admin ? { admin: { email, property, properties, problem } } : {}),
  };
}
export async function setProperty(siteId: string, property: string) {
  if (!configured()) throw new StoreError("The Google key is not set.", 503);
  if (!(await readProperties(await readKey())).includes(property)) throw new StoreError("Our Google account cannot read this property.");
  failed.delete(`${siteId} ${property}`);
  await store(siteId, (doc) => {
    if (doc.property !== property) delete doc.numbers;
    doc.property = property;
  });
}
