import "server-only";
import { withDoc } from "./doc-store";
import { StoreError } from "./server";
import type { Carrier, Locker } from "./delivery-ways";
import { foldText } from "./shop-zones";

// Parcel lockers of Latvia, Lithuania and Estonia from the carriers' public lists (no key needed).
// Kept in one document per carrier and refreshed once a day; when the carrier does not answer,
// yesterday's list is used.
const DAY = 24 * 3600_000;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
type Row = Record<string, unknown>;
const SOURCES: Record<Carrier, { url: string; read: (row: Row) => Locker | null }> = {
  omniva: {
    url: "https://www.omniva.ee/locations.json",
    // TYPE 0 = parcel locker, 1 = post office.
    read: (r) => {
      if (text(r.TYPE) !== "0" || !text(r.ZIP)) return null;
      const town = text(r.A3_NAME) || text(r.A2_NAME) || text(r.A1_NAME);
      const street = [text(r.A5_NAME), text(r.A7_NAME)].filter(Boolean).join(" ");
      return { id: text(r.ZIP), name: text(r.NAME), address: [street, town].filter(Boolean).join(", "), town, country: text(r.A0_NAME) };
    },
  },
  dpd: {
    url: "https://dpdbaltics.com/PickupParcelShopData.json",
    read: (r) => {
      if (!text(r.parcelShopId)) return null;
      const street = [text(r.street), text(r.houseNo)].filter(Boolean).join(" ");
      return { id: text(r.parcelShopId), name: text(r.companyName), address: [street, text(r.city)].filter(Boolean).join(", "), town: text(r.city), country: text(r.countryCode) };
    },
  },
};
interface LockerDoc {
  at: number;
  rows: Locker[];
}
const store = <T>(carrier: Carrier, fn: (d: LockerDoc) => T, write = true) => withDoc<LockerDoc, T>(`lockers:${carrier}`, () => ({ at: 0, rows: [] }), fn, write);
const memory = new Map<Carrier, LockerDoc>();
const running = new Map<Carrier, Promise<Locker[]>>();

async function load(carrier: Carrier): Promise<Locker[]> {
  const kept = await store(carrier, (d) => ({ ...d }), false);
  let doc = kept;
  if (Date.now() - kept.at > DAY)
    try {
      const { url, read } = SOURCES[carrier];
      const response = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" });
      const data: unknown = response.ok ? await response.json() : null;
      const rows = Array.isArray(data) ? data.flatMap((row) => read(row as Row) ?? []) : [];
      // A broken or half-empty answer never replaces a good list.
      if (rows.length < 100 || rows.length < kept.rows.length / 2) throw new Error("short list");
      doc = { at: Date.now(), rows };
      await store(carrier, (d) => Object.assign(d, doc));
    } catch {
      // Try again in an hour.
      doc = { at: Date.now() - DAY + 3600_000, rows: kept.rows };
    }
  memory.set(carrier, doc);
  if (!doc.rows.length) throw new StoreError("The list of parcel lockers is unavailable. Please try again later.", 503);
  return doc.rows;
}
async function lockers(carrier: Carrier): Promise<Locker[]> {
  const known = memory.get(carrier);
  if (known?.rows.length && Date.now() - known.at < DAY) return known.rows;
  const active = running.get(carrier) ?? load(carrier).finally(() => running.delete(carrier));
  running.set(carrier, active);
  return active;
}
export async function searchLockers(carrier: Carrier, country: string, query: string): Promise<Locker[]> {
  const words = foldText(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const rows = (await lockers(carrier)).filter((l) => l.country === country);
  const scored = rows.flatMap((l) => {
    const all = foldText(`${l.name} ${l.address}`);
    if (!words.every((w) => all.includes(w))) return [];
    return [{ l, score: words.length && foldText(l.town).startsWith(words[0]) ? 0 : 1 }];
  });
  return scored.sort((a, b) => a.score - b.score || a.l.town.localeCompare(b.l.town) || a.l.name.localeCompare(b.l.name)).slice(0, 40).map((x) => x.l);
}
export const findLocker = async (carrier: Carrier, id: string) => (await lockers(carrier)).find((l) => l.id === id) ?? null;
