"use client";
import { useEffect, useState } from "react";
import { ChevronDown, Globe, MapPin, Package, Plus, Store, Trash2, Truck, X } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { CARRIERS, COUNTRIES, countryName, EU, LOCKER_COUNTRIES, type DeliveryPlan, type TermUnit, type Way, type Where } from "@/lib/builder/delivery-ways";
import { AdminPanel, subPanel } from "@/components/admin/admin-panel";
import { field, Field } from "@/components/admin/catalog/fields";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

// Delivery of any shop (Vova, 2026-12-23): one list of ways; a way opens in place. The website's
// checkout asks for the country and shows only the ways that go there (lib/builder/delivery-ways.ts).
type Draft = Omit<Way, "price" | "freeFrom" | "term"> & { price: string; freeFrom: string; termFrom: string; termTo: string; unit: TermUnit };
interface Loaded {
  plan: DeliveryPlan;
  stamp: string;
}
const white = "bg-[#fff]!";
const toDraft = ({ price, freeFrom, term, ...way }: Way): Draft => ({
  ...way,
  price: String(price),
  freeFrom: freeFrom === null ? "" : String(freeFrom),
  termFrom: term ? String(term.from) : "",
  termTo: term ? String(term.to) : "",
  unit: term?.unit ?? "days",
});
const number = (value: string) => Number(value.replace(/\s/g, "").replace(",", "."));
const euro = (n: number) => (Number.isFinite(n) ? `${n % 1 ? n.toFixed(2) : n} €` : "Check the price");
const country = (code: string) => countryName(code, "en");
const nameOf = (way: Pick<Way, "kind" | "carrier">) =>
  way.kind === "pickup" ? "Pickup" : way.kind === "locker" ? `${CARRIERS[way.carrier!]} lockers` : way.kind === "post" ? "Post" : "Courier";
const ICONS = { pickup: Store, locker: Package, courier: Truck, post: Globe };
function whereText(way: Pick<Way, "kind" | "address" | "where">) {
  const { where } = way;
  if (way.kind === "pickup") return way.address || "Address is missing";
  if (where.type === "world") return "All other countries";
  if (where.type === "km") return where.from ? `${where.from} to ${where.to} km from you` : `Up to ${where.to} km from you`;
  const list = where.type === "towns" ? where.towns : where.countries;
  if (where.type === "countries" && EU.filter((c) => list.includes(c)).length > 20) return `European Union, ${list.length} countries`;
  const names = where.type === "towns" ? list : list.map(country);
  if (!names.length) return where.type === "towns" ? "Add towns" : "Choose countries";
  return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
}
const termText = (d: Draft) => (d.termFrom || d.termTo ? `${[...new Set([d.termFrom, d.termTo].filter(Boolean))].join("–")} ${(d.termTo || d.termFrom) === "1" ? d.unit.slice(0, -1) : d.unit}` : "");

async function call(method?: string, body?: unknown): Promise<Loaded> {
  const response = await fetch(withSite("/api/builder/delivery-plan"), {
    cache: "no-store",
    ...(method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "This did not work. Please try again.");
  return data;
}

function Chips({ items, label, onRemove }: { items: string[]; label: (item: string) => string; onRemove: (item: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <ul className="flex flex-wrap gap-1.5">
      {(all ? items : items.slice(0, 12)).map((item) => (
        <li key={item} className="flex items-center gap-1 rounded-full bg-[#fff] py-1.5 pr-1.5 pl-3 text-sm">
          {label(item)}
          <button type="button" aria-label={`Remove ${label(item)}`} className="grid size-5 place-items-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-black" onClick={() => onRemove(item)}>
            <X className="size-3.5" />
          </button>
        </li>
      ))}
      {items.length > 12 && (
        <li>
          <button type="button" className="px-2 py-1.5 text-sm text-neutral-600 underline-offset-4 hover:underline" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `${items.length - 12} more`}
          </button>
        </li>
      )}
    </ul>
  );
}

function WhereEditor({ way, onChange }: { way: Draft; onChange: (patch: Partial<Draft>) => void }) {
  const [town, setTown] = useState("");
  const { where } = way;
  const set = (next: Where) => onChange({ where: next });
  if (way.kind === "pickup")
    return (
      <Field label="Where the buyer comes">
        <input className={cn(field, white)} placeholder="Street, house, town" maxLength={200} value={way.address ?? ""} onChange={(e) => onChange({ address: e.target.value })} />
      </Field>
    );
  if (where.type === "world") return <p className="text-sm text-neutral-600">Every country that is not in your other ways.</p>;
  if (where.type === "km")
    return (
      <div className="grid grid-cols-2 gap-4 sm:max-w-md">
        {(["from", "to"] as const).map((end) => (
          <Field key={end} label={end === "from" ? "From, km" : "To, km"}>
            <input inputMode="decimal" className={cn(field, white)} value={where[end] || (end === "from" ? "0" : "")} onChange={(e) => set({ ...where, [end]: number(e.target.value) || 0 })} />
          </Field>
        ))}
      </div>
    );
  if (where.type === "towns") {
    const add = () => {
      const names = town.split(",").map((x) => x.trim()).filter(Boolean);
      set({ ...where, towns: [...where.towns, ...names.filter((n) => !where.towns.some((x) => x.toLowerCase() === n.toLowerCase()))] });
      setTown("");
    };
    return (
      <div className="space-y-3">
        <Chips items={where.towns} label={(x) => x} onRemove={(x) => set({ ...where, towns: where.towns.filter((y) => y !== x) })} />
        <div className="flex gap-2 sm:max-w-md">
          <input
            aria-label="Add towns"
            placeholder="Riga, Jurmala, Ogre"
            className={cn(field, white)}
            value={town}
            onChange={(e) => setTown(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add();
            }}
          />
          <Button type="button" variant="outline" className="h-11 bg-[#fff] px-5" disabled={!town.trim()} onClick={add}>
            Add
          </Button>
        </div>
      </div>
    );
  }
  const allowed = way.kind === "locker" ? LOCKER_COUNTRIES : COUNTRIES;
  const left = allowed.filter((c) => !where.countries.includes(c)).sort((a, b) => country(a).localeCompare(country(b)));
  return (
    <div className="space-y-3">
      <Chips items={where.countries} label={country} onRemove={(c) => set({ ...where, countries: where.countries.filter((x) => x !== c) })} />
      {left.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select aria-label="Add a country" className={cn(field, white, "w-56")} value="" onChange={(e) => e.target.value && set({ ...where, countries: [...where.countries, e.target.value] })}>
            <option value="">Add a country</option>
            {left.map((c) => (
              <option key={c} value={c}>
                {country(c)}
              </option>
            ))}
          </select>
          {way.kind !== "locker" && EU.some((c) => !where.countries.includes(c)) && (
            <Button type="button" variant="outline" className="h-11 bg-[#fff] px-4" onClick={() => set({ ...where, countries: [...new Set([...where.countries, ...EU])] })}>
              Add the European Union
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function WayRow({ way, open, onToggle, onChange, onRemove }: { way: Draft; open: boolean; onToggle: () => void; onChange: (patch: Partial<Draft>) => void; onRemove: () => void }) {
  const Icon = ICONS[way.kind];
  const price = number(way.price);
  return (
    <li className={cn(subPanel, !way.on && !open && "opacity-60")}>
      <div className="flex items-center gap-3 pr-4">
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl py-3.5 pl-4 text-left">
          <Icon className="size-5 shrink-0 text-neutral-600" />
          <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[1.6fr_1fr_0.8fr] sm:items-center sm:gap-4">
            <span className="block min-w-0">
              <span className="block truncate text-base font-semibold">{nameOf(way)}</span>
              <span className="block truncate text-sm text-neutral-600">{whereText(way)}</span>
            </span>
            <span className="block text-base">
              <span className="font-semibold">{way.price.trim() === "" ? "Enter the price" : price === 0 ? "Free" : euro(price)}</span>
              {price > 0 && way.freeFrom.trim() && <span className="ml-2 text-sm text-neutral-600 sm:ml-0 sm:block">free from {euro(number(way.freeFrom))}</span>}
            </span>
            <span className="block text-sm text-neutral-600">{termText(way)}</span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-neutral-500 transition-transform", open && "rotate-180")} />
        </button>
        <Switch aria-label={`${nameOf(way)}, ${whereText(way)}: on the website`} checked={way.on} onCheckedChange={(on) => onChange({ on })} />
      </div>
      {open && (
        <div className="space-y-5 px-4 pt-1 pb-5 sm:pl-13">
          <WhereEditor way={way} onChange={onChange} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-[1fr_1fr_1.6fr]">
            <Field label="Price, €">
              <input inputMode="decimal" className={cn(field, white)} value={way.price} onChange={(e) => onChange({ price: e.target.value })} />
            </Field>
            <Field label="Free for orders from, €">
              <input inputMode="decimal" placeholder="Never free" className={cn(field, white)} disabled={way.price.trim() !== "" && price === 0} value={price === 0 ? "" : way.freeFrom} onChange={(e) => onChange({ freeFrom: e.target.value })} />
            </Field>
            <div className="col-span-2 text-sm text-neutral-600 lg:col-span-1">
              How long it takes
              <span className="mt-1.5 flex items-center gap-2">
                <input aria-label="From" inputMode="numeric" className={cn(field, white, "min-w-0 flex-1")} value={way.termFrom} onChange={(e) => onChange({ termFrom: e.target.value })} />
                <span>to</span>
                <input aria-label="To" inputMode="numeric" className={cn(field, white, "min-w-0 flex-1")} value={way.termTo} onChange={(e) => onChange({ termTo: e.target.value })} />
                <select aria-label="Unit" className={cn(field, white, "w-28")} value={way.unit} onChange={(e) => onChange({ unit: e.target.value as TermUnit })}>
                  <option value="minutes">minutes</option>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </select>
              </span>
            </div>
          </div>
          <button type="button" className="inline-flex items-center gap-2 text-sm text-neutral-600 hover:text-red-600" onClick={onRemove}>
            <Trash2 className="size-4" />
            Remove this way
          </button>
        </div>
      )}
    </li>
  );
}

export function DeliveryWays() {
  const [data, setData] = useState<Loaded>();
  const [ways, setWays] = useState<Draft[]>([]);
  const [origin, setOrigin] = useState({ country: "LV", address: "" });
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const show = (next: Loaded) => {
    setData(next);
    setWays(next.plan.ways.map(toDraft));
    setOrigin({ country: next.plan.origin.country, address: next.plan.origin.address });
  };
  useEffect(() => {
    call().then(show, (e: Error) => setError(e.message));
  }, []);
  const dirty =
    !!data &&
    (JSON.stringify(ways) !== JSON.stringify(data.plan.ways.map(toDraft)) || origin.country !== data.plan.origin.country || origin.address !== data.plan.origin.address);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);
  if (!data) return <p role="status">{error || "Loading…"}</p>;

  const change = (id: string, patch: Partial<Draft>) => {
    setSaved(false);
    setWays((all) => all.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };
  const add = (patch: Pick<Draft, "kind" | "where"> & Partial<Draft>) => {
    const id = crypto.randomUUID().slice(0, 13);
    setSaved(false);
    setWays((all) => [...all, { id, on: true, price: "", freeFrom: "", termFrom: "", termTo: "", unit: "days", ...patch }]);
    setOpen(id);
  };
  const home: Where = { type: "countries", countries: [origin.country] };
  const farthest = Math.max(0, ...ways.map((w) => (w.where.type === "km" ? w.where.to : 0)));
  const choices: [string, string, () => void][] = [
    ["Pickup", "The buyer comes to you", () => add({ kind: "pickup", where: home, address: origin.address, price: "0" })],
    ["Omniva lockers", "Latvia, Lithuania, Estonia", () => add({ kind: "locker", carrier: "omniva", where: { type: "countries", countries: LOCKER_COUNTRIES } })],
    ["DPD Pickup lockers", "Latvia, Lithuania, Estonia", () => add({ kind: "locker", carrier: "dpd", where: { type: "countries", countries: LOCKER_COUNTRIES } })],
    ["Courier in the whole country", country(origin.country), () => add({ kind: "courier", where: home })],
    ["Courier to chosen towns", "Its own price for a list of towns", () => add({ kind: "courier", where: { type: "towns", country: origin.country, towns: [] } })],
    ...(origin.country === "LV"
      ? [["Courier by distance", "For example, up to 5 km", () => add({ kind: "courier", unit: "minutes", where: { type: "km", from: farthest, to: farthest + 5 } })] as [string, string, () => void]]
      : []),
    ["Courier to the European Union", "One price for the EU countries", () => add({ kind: "courier", where: { type: "countries", countries: EU.filter((c) => c !== origin.country) } })],
    ["The rest of the world", "By post, all other countries", () => add({ kind: "post", where: { type: "world" } })],
  ];
  async function save() {
    setError("");
    const wrong = ways.find((w) => {
      const numbers = [w.freeFrom, w.termFrom, w.termTo].filter((x) => x.trim());
      return !w.price.trim() || !(number(w.price) >= 0) || numbers.some((x) => !(number(x) >= 0));
    });
    if (wrong) {
      setOpen(wrong.id);
      return setError(`Check the price and the time: ${nameOf(wrong)}, ${whereText(wrong)}.`);
    }
    setBusy(true);
    try {
      show(
        await call("PUT", {
          stamp: data!.stamp,
          origin,
          ways: ways.map(({ price, freeFrom, termFrom, termTo, unit, ...way }) => ({
            ...way,
            price: number(price),
            freeFrom: number(price) > 0 && number(freeFrom) > 0 ? number(freeFrom) : null,
            term: termFrom.trim() || termTo.trim() ? { from: Math.round(number(termFrom || termTo)), to: Math.round(number(termTo || termFrom)), unit } : null,
          })),
        }),
      );
      setOpen("");
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This did not work. Please try again.");
    }
    setBusy(false);
  }
  const addMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#f5f5f5] px-4 text-sm font-medium hover:bg-[#efefef]">
        <Plus className="size-4" />
        Add a way
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {choices.map(([title, hint, run]) => (
          <DropdownMenuItem key={title} className="py-2" onClick={run}>
            <span>
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-sm text-neutral-500">{hint}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <AdminPanel
      title="Delivery"
      toolbar={
        <>
          <p className="min-w-0 flex-1 basis-60 text-base text-neutral-600">The buyer chooses a country and sees only what goes there.</p>
          {addMenu}
        </>
      }
    >
      <fieldset disabled={busy} className="min-w-0">
        <div className="mb-5 grid gap-4 sm:grid-cols-[14rem_1fr]">
          <Field label="Your country">
            <select className={field} value={origin.country} onChange={(e) => { setSaved(false); setOrigin({ ...origin, country: e.target.value }); }}>
              {[...COUNTRIES].sort((a, b) => country(a).localeCompare(country(b))).map((c) => (
                <option key={c} value={c}>
                  {country(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Address of your shop or warehouse">
            <span className="relative block">
              <MapPin className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-neutral-500" />
              <input className={cn(field, "pl-10")} placeholder="Street, house, town" maxLength={200} value={origin.address} onChange={(e) => { setSaved(false); setOrigin({ ...origin, address: e.target.value }); }} />
            </span>
          </Field>
        </div>
        {ways.length ? (
          <ul className="space-y-2">
            {ways.map((way) => (
              <WayRow key={way.id} way={way} open={open === way.id} onToggle={() => setOpen(open === way.id ? "" : way.id)} onChange={(patch) => change(way.id, patch)} onRemove={() => { setSaved(false); setWays(ways.filter((w) => w.id !== way.id)); }} />
            ))}
          </ul>
        ) : (
          <p className={cn(subPanel, "px-5 py-12 text-center text-base text-neutral-600")}>No ways yet. Add pickup, parcel lockers or a courier.</p>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button className="h-11 px-6 text-base" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {dirty && !busy && (
          <Button variant="ghost" className="h-11 text-neutral-600" onClick={() => { show(data); setError(""); }}>
            Undo changes
          </Button>
        )}
        {saved && !dirty && (
          <p role="status" className="text-sm text-emerald-700">
            Saved. It is on your website.
          </p>
        )}
      </div>
    </AdminPanel>
  );
}
