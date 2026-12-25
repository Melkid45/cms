import "server-only";
import { readProject, StoreError, writeProject } from "../server";
import { gatBase, importImage } from "../gat/server";
import { briefForAi, LANGUAGE_NAMES, STOCK } from "./generate";
import { type Photo, placePhotos } from "./content";
import { changeRecord, logEvent, onboardingStore, parseJson, readRecord, recordAi } from "./store";

// Pictures for a new website whose client gave no photos (Vova, 2026-12-24: up to 1 EUR a website).
// Paid from the studio's own account in the AI photo service. Off until the owner sets both
// CMS_DRAFT_PHOTOS=1 and GAT_KEY_DRAFTS. Anyone can sign up, so there is a daily limit as well.
const ACTION = "606ec300-b809-4470-86a0-6198f912a227"; // picture by description, 16:9
const COUNT = 5;
const MAX_CENTS = 100;
const DAY = 24 * 3600_000;
const LATE = 15 * 60_000;
const key = () => process.env.GAT_KEY_DRAFTS || "";
export const draftPhotosOn = () => process.env.CMS_DRAFT_PHOTOS === "1" && !!key() && !!gatBase();
const perDay = () => Math.max(0, Number(process.env.CMS_DRAFT_PHOTOS_DAY) || 10);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Job = { id?: string; jobId?: string; status?: string; priceCents?: number; outputs?: { variant: string; url: string }[] };
async function service(path: string, body?: unknown): Promise<Job> {
  const r = await fetch(`${gatBase()}/api/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`photo service ${r.status}`);
  return r.json();
}

// Reserves the pictures inside the lock: once a website, not more than the daily limit.
const reserve = (id: string) =>
  onboardingStore((data) => {
    const record = data.items.find((item) => item.id === id);
    if (!record || record.mock || record.photos.length || record.aiPhotos || record.step !== "review") return false;
    const today = data.items.filter((item) => item.aiPhotos && Date.now() - Date.parse(item.aiPhotos.at) < DAY).length;
    if (today >= perDay()) return false;
    record.aiPhotos = { state: "working", at: new Date().toISOString(), cents: 0, photos: [] };
    return true;
  });

async function scenes(id: string) {
  const record = await readRecord(id);
  const brief = record.brief!;
  const result = await recordAi(id, "plan pictures", {
    system: `You are the photo editor of a small-business website. Plan ${COUNT} photographs that fit this exact business; the first is the opening picture. Each shows a different thing: the place, the work or product, a detail, customers from behind, the surroundings. For each: "name" (what is in the picture, English, up to 12 words), "description" (English, 40-70 words: a real editorial photograph, scene, light, lens; the subject in the middle with calm space around it) and "alt" (short description in ${LANGUAGE_NAMES[brief.languages[0]] || "English"}). Never: text, screens, displays, documents, logos, readable signs, brands, number plates, recognisable faces, named cities or skylines, landmarks, awards, before/after results. The pictures must not claim to be this very place: show the kind of business. Answer JSON: {"photos": [{"name": "", "description": "", "alt": ""}]}`,
    user: `Brief: ${briefForAi(brief)}`,
    maxTokens: 1500,
    json: true,
    mock: () => JSON.stringify({ photos: [] }),
  });
  const list = parseJson<{ photos?: { name?: unknown; description?: unknown; alt?: unknown }[] }>(result.text).photos;
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  return (Array.isArray(list) ? list : [])
    .map((p) => ({ name: text(p?.name, 200), description: text(p?.description, 1500), alt: text(p?.alt, 160) }))
    .filter((p) => p.name && p.description)
    .slice(0, COUNT);
}

async function picture(id: string, siteId: string, scene: { name: string; description: string; alt: string }, n: number) {
  const spend = (cents: number) =>
    changeRecord(id, (record) => {
      record.aiPhotos!.cents += cents;
    });
  const started = await service("/jobs", {
    actionId: ACTION,
    tier: "premium",
    product: { name: scene.name, description: `${scene.description} No text, no logos, no readable signs.` },
    idempotencyKey: `draft-${id}-${n}`,
    source: { project: "CRM", purpose: "website draft of a client without photos" },
  });
  const job = started.id ?? started.jobId;
  if (!job) throw new Error("photo service: no job");
  await spend(started.priceCents ?? 0);
  for (let i = 0; i < 80; i++) {
    await wait(5000);
    const state = await service(`/jobs/${encodeURIComponent(job)}`).catch(() => null);
    if (state?.status === "failed") throw new Error("photo service: failed");
    const url = state?.status === "succeeded" && (state.outputs?.find((o) => o.variant === "main") ?? state.outputs?.[0])?.url;
    if (url) return { url: (await importImage(siteId, url, scene.alt || scene.name)).url, alt: scene.alt } satisfies Photo;
  }
  throw new Error("photo service: too slow");
}

// Runs after the draft is shown (route.ts): the client reads the texts while the pictures are made.
export async function makePhotos(id: string) {
  if (!draftPhotosOn() || !(await reserve(id))) return;
  let photos: Photo[] = [];
  try {
    const { siteId } = await readRecord(id);
    const plan = await scenes(id);
    // The first one tells the price: the rest starts only when all of them stay within the limit.
    const first = plan.length ? await picture(id, siteId, plan[0], 0) : null;
    const cents = (await readRecord(id)).aiPhotos!.cents;
    const more = Math.min(plan.length - 1, cents > 0 ? Math.floor(MAX_CENTS / cents) - 1 : COUNT);
    const rest = await Promise.allSettled(plan.slice(1, 1 + Math.max(0, more)).map((scene, n) => picture(id, siteId, scene, n + 1)));
    photos = [...(first ? [first] : []), ...rest.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))];
    if (photos.length) await putPhotos(id, photos);
  } catch (error) {
    await changeRecord(id, (record) => logEvent(record, `Pictures: ${error instanceof Error ? error.message : "error"}`.slice(0, 300), "system")).catch(() => undefined);
  }
  await changeRecord(id, (record) => {
    record.aiPhotos = { ...record.aiPhotos!, state: photos.length ? "done" : "failed", photos };
    if (photos.length) logEvent(record, `${photos.length} pictures made (${record.aiPhotos.cents} cents)`, "AI");
  });
}

// Only pictures that still are the library's own change: what somebody chose meanwhile stays.
async function putPhotos(id: string, photos: Photo[]) {
  for (let attempt = 0; ; attempt++) {
    const record = await readRecord(id);
    if (!["review", "translation"].includes(record.step)) return;
    const project = await readProject(record.siteId);
    const own = new Set(record.pages.map((p) => p.pageId));
    const stock = new Set(STOCK[record.brief!.niche] ?? []);
    let n = 0;
    for (const page of project.pages) if (own.has(page.id)) n = placePhotos(page.sections, photos, n, (value, sample) => value === sample || stock.has(value));
    try {
      await writeProject(project, undefined, "super-admin", { siteId: record.siteId });
      return;
    } catch (error) {
      if (attempt > 2 || !(error instanceof StoreError) || error.status !== 409) throw error;
    }
  }
}
// A server restart in the middle must not leave the client waiting.
export const photosWorking = (record: { aiPhotos?: { state: string; at: string } }) => record.aiPhotos?.state === "working" && Date.now() - Date.parse(record.aiPhotos.at) < LATE;
