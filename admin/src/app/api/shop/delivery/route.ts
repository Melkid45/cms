import { clientIp, errorResponse, StoreError } from "@/lib/builder/server";
import { CARRIERS, countriesOf, countryName, needsAddress, waysFor, type Carrier } from "@/lib/builder/delivery-ways";
import { livePlan, locate } from "@/lib/builder/delivery-plan";
import { searchLockers } from "@/lib/builder/lockers";
import { lookupAllowed } from "@/lib/builder/lv-register";
import { readRegistry } from "@/lib/builder/sites";
export const runtime = "nodejs";

// Public delivery choice of a shop's checkout (prices are decided again when the order is sent):
//   site, locale                     → countries the shop delivers to
//   site, country, address, lat, lon → ways for that address
//   site, country, lockers, q        → parcel lockers of one carrier
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!lookupAllowed(clientIp(request), 300)) throw new StoreError("Too many requests.", 429);
    const query = new URL(request.url).searchParams;
    const siteId = query.get("site") || "";
    if (!(await readRegistry()).sites.some((s) => s.id === siteId)) throw new StoreError("Not found.", 404);
    const plan = await livePlan(siteId);
    if (!plan) return Response.json({ on: false }, { headers });
    const country = (query.get("country") || "").toUpperCase();
    const carrier = query.get("lockers");
    if (carrier) {
      if (!Object.hasOwn(CARRIERS, carrier) || !plan.ways.some((w) => w.on && w.carrier === carrier)) throw new StoreError("Not found.", 404);
      return Response.json({ lockers: await searchLockers(carrier as Carrier, country, (query.get("q") || "").slice(0, 80)) }, { headers });
    }
    if (country) {
      const lat = Number(query.get("lat") || NaN);
      const lon = Number(query.get("lon") || NaN);
      const point = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
      const to = await locate(plan, { country, address: (query.get("address") || "").slice(0, 300), point });
      return Response.json({ ways: waysFor(plan, to), needsAddress: needsAddress(plan, country) }, { headers });
    }
    const locale = /^[a-z]{2}$/.test(query.get("locale") || "") ? query.get("locale")! : "en";
    const countries = countriesOf(plan)
      .map((code) => ({ code, name: countryName(code, locale) }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    return Response.json({ on: true, home: plan.origin.country, countries, pickup: plan.ways.some((w) => w.on && w.kind === "pickup") }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
