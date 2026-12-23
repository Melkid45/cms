import { kmBetween, placeInAddress, type Point } from "./shop-zones";

// Ways of delivery of any shop (Vova, 2026-12-23): one list, each way has a "where", a price,
// "free from" and a term. The buyer picks a country and sees only the ways that go there.
// Shared by the admin screen, the website's checkout and the server, which decides.
export const CARRIERS = { omniva: "Omniva", dpd: "DPD Pickup" } as const;
export type Carrier = keyof typeof CARRIERS;
// Countries where the lists of parcel lockers have addresses (lockers.ts).
export const LOCKER_COUNTRIES = ["LV", "LT", "EE"];
export type WayKind = "pickup" | "locker" | "courier" | "post";
export type Where =
  | { type: "countries"; countries: string[] }
  | { type: "world" }
  | { type: "towns"; country: string; towns: string[] }
  | { type: "km"; from: number; to: number };
export type TermUnit = "minutes" | "hours" | "days";
export interface Way {
  id: string;
  kind: WayKind;
  on: boolean;
  carrier?: Carrier;
  // Pickup only: where the buyer comes.
  address?: string;
  where: Where;
  price: number;
  freeFrom: number | null;
  term: { from: number; to: number; unit: TermUnit } | null;
}
export interface DeliveryPlan {
  // Where the shop is: distances are counted from here.
  origin: { country: string; address: string; point: Point | null };
  ways: Way[];
}
export interface Locker {
  id: string;
  name: string;
  address: string;
  town: string;
  country: string;
}

export const EU = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");
const REST =
  "AD AE AF AG AL AM AO AR AU AZ BA BB BD BF BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV DJ DM DO DZ EC EG ER ET FJ FM GA GB GD GE GH GM GN GQ GT GW GY HK HN HT ID IL IN IQ IR IS JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LY MA MC MD ME MG MH MK ML MM MN MO MR MU MV MW MX MY MZ NA NE NG NI NO NP NR NZ OM PA PE PG PH PK PS PW PY QA RS RU RW SA SB SC SD SG SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW".split(" ");
export const COUNTRIES = [...EU, ...REST];
export const countryName = (code: string, locale: string) => {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

// Texts of the checkout and of the orders, in the website's language.
const unit = (locale: string, n: number, name: "minute" | "hour" | "day") =>
  new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "long" }).formatToParts(n).filter((p) => p.type === "unit").map((p) => p.value).join("");
const TEXT = {
  lv: { country: "Valsts", home: "Latvija", how: "Saņemšanas veids", pickup: "Saņemt uz vietas", locker: "pakomāts", courier: "Kurjers", post: "Pasts", address: "Iela, māja, pilsēta", findLocker: "Meklēt pakomātu: pilsēta vai iela", byAddress: "pēc adreses", free: "Bez maksas", change: "Mainīt", noLocker: "Nekas nav atrasts.", notThere: "Uz šo adresi kurjers nepiegādā. Pārbaudiet adresi vai izvēlieties citu veidu.", enterAddress: "Ievadiet piegādes adresi.", chooseWay: "Izvēlieties saņemšanas veidu.", chooseLocker: "Izvēlieties pakomātu.", failed: "Neizdevās ielādēt. Mēģiniet vēlreiz." },
  ru: { country: "Страна", home: "Наша страна", how: "Способ получения", pickup: "Самовывоз", locker: "пакомат", courier: "Курьер", post: "Почта", address: "Улица, дом, город", findLocker: "Найти пакомат: город или улица", byAddress: "по адресу", free: "Бесплатно", change: "Изменить", noLocker: "Ничего не найдено.", notThere: "По этому адресу курьер не доставляет. Проверьте адрес или выберите другой способ.", enterAddress: "Введите адрес доставки.", chooseWay: "Выберите способ получения.", chooseLocker: "Выберите пакомат.", failed: "Не удалось загрузить. Попробуйте ещё раз." },
  en: { country: "Country", home: "Our country", how: "Delivery", pickup: "Pickup", locker: "parcel locker", courier: "Courier", post: "Post", address: "Street, house, town", findLocker: "Find a locker: town or street", byAddress: "by address", free: "Free", change: "Change", noLocker: "Nothing found.", notThere: "The courier does not go to this address. Check it or choose another way.", enterAddress: "Enter the delivery address.", chooseWay: "Choose the delivery.", chooseLocker: "Choose a parcel locker.", failed: "This did not load. Please try again." },
  de: { country: "Land", home: "Unser Land", how: "Lieferung", pickup: "Abholung", locker: "Paketautomat", courier: "Kurier", post: "Post", address: "Straße, Hausnummer, Ort", findLocker: "Paketautomat suchen: Ort oder Straße", byAddress: "nach Adresse", free: "Kostenlos", change: "Ändern", noLocker: "Nichts gefunden.", notThere: "An diese Adresse liefert der Kurier nicht. Prüfen Sie die Adresse oder wählen Sie eine andere Lieferung.", enterAddress: "Geben Sie die Lieferadresse ein.", chooseWay: "Wählen Sie die Lieferung.", chooseLocker: "Wählen Sie einen Paketautomaten.", failed: "Laden fehlgeschlagen. Bitte versuchen Sie es erneut." },
};
export function wayText(locale: string) {
  const code = (Object.hasOwn(TEXT, locale) ? locale : "en") as keyof typeof TEXT;
  const t = TEXT[code];
  return {
    ...t,
    name: (way: Pick<Way, "kind" | "carrier">) => (way.kind === "locker" ? `${CARRIERS[way.carrier!].replace(" Pickup", "")} ${t.locker}` : t[way.kind]),
    term: (term: Way["term"]) =>
      term ? `${term.from === term.to ? term.to : `${term.from}–${term.to}`} ${unit(code, term.from === term.to ? term.to : Math.max(term.to, 2), term.unit === "minutes" ? "minute" : term.unit === "hours" ? "hour" : "day").trim()}` : "",
  };
}

export const wayPrice = (way: Pick<Way, "price" | "freeFrom">, subtotal: number) =>
  way.freeFrom !== null && subtotal >= way.freeFrom ? 0 : Math.round(way.price * 100) / 100;

// Countries the shop delivers to, or "world".
export function countriesOf(plan: DeliveryPlan): string[] {
  const on = plan.ways.filter((w) => w.on && w.kind !== "pickup");
  if (on.some((w) => w.where.type === "world")) return COUNTRIES;
  const set = new Set(on.flatMap((w) => (w.where.type === "countries" ? w.where.countries : w.where.type === "towns" ? [w.where.country] : [plan.origin.country])));
  return COUNTRIES.filter((c) => set.has(c));
}
// A town or distance rule needs the buyer's address before its price is known.
export const needsAddress = (plan: DeliveryPlan, country: string) =>
  plan.ways.some((w) => w.on && ((w.where.type === "towns" && w.where.country === country) || (w.where.type === "km" && plan.origin.country === country)));

// Ways for one address. The closest rule wins among ways of one kind: distance, then towns, then
// the country, then "the rest of the world"; so "Riga 0 €" and "Latvia 6 €" do not both appear.
export function waysFor(plan: DeliveryPlan, to: { country: string; address?: string; point?: Point | null }): Way[] {
  const rank = (way: Way): number => {
    const { where } = way;
    if (way.kind === "pickup") return 1;
    if (where.type === "countries") return where.countries.includes(to.country) ? 2 : 0;
    if (where.type === "world") return 1;
    if (where.type === "towns")
      return where.country === to.country && !!to.address && !!placeInAddress(to.address, where.towns.map((name) => ({ name, zone: 0, km: 0 }))) ? 3 : 0;
    if (to.country !== plan.origin.country || !plan.origin.point || !to.point) return 0;
    const km = kmBetween(plan.origin.point, to.point);
    return km <= where.to && (km > where.from || where.from === 0) ? 4 : 0;
  };
  const found = plan.ways.filter((w) => w.on).map((way) => ({ way, rank: rank(way) })).filter((x) => x.rank);
  // A courier and the post are one choice: "the rest of the world" is only for countries without their own way.
  const group = (way: Way) => way.carrier ?? (way.kind === "post" ? "courier" : way.kind);
  const best = (way: Way) => Math.max(...found.filter((x) => group(x.way) === group(way)).map((x) => x.rank));
  return found.filter((x) => x.way.kind === "pickup" || x.rank === best(x.way)).map((x) => x.way);
}
