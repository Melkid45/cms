"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import type { DeliverySettings } from "@/lib/builder/shop-delivery";
import { AdminPanel, Segmented, subPanel } from "@/components/admin/admin-panel";
import { DeliveryWays } from "@/components/admin/delivery-ways";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Delivery of a shop in one screen (Vova, 2026-12-23): price, "free from" and term per zone, one save
// for all languages. The website's calculator and the orders use the numbers at once.
type Zone = Omit<DeliverySettings["zones"][number], "price" | "from"> & { price: string; from: string };
// The same order as on the website's map and calculator (contact.scss).
const COLORS = ["bg-[#16a34a]", "bg-[#f59e0b]", "bg-[#ea580c]"];
const toDraft = (d: DeliverySettings): Zone[] => d.zones.map((z) => ({ ...z, price: String(z.price), from: z.from ? String(z.from) : "" }));
const toNumber = (value: string) => Number(value.replace(/\s/g, "").replace(",", "."));

async function call(method?: string, body?: unknown) {
  const response = await fetch(withSite("/api/builder/shop-delivery"), {
    cache: "no-store",
    ...(method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "This did not work. Please try again.");
  return data.delivery as DeliverySettings | null;
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm text-neutral-600">{label}</span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

function Towns({ zone, index, zones, onAdd, onRemove }: { zone: Zone; index: number; zones: Zone[]; onAdd: (name: string) => void; onRemove: (name: string) => void }) {
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const from = text.trim() && zones.findIndex((z, i) => i !== index && z.places.some((p) => p.toLowerCase() === text.trim().toLowerCase()));
  const add = () => {
    if (text.trim()) onAdd(text.trim());
    setText("");
  };
  const list = all ? zone.places : zone.places.slice(0, 12);
  return (
    <div>
      <p className="text-sm text-neutral-600">Towns in this zone</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {list.map((name) => (
          <li key={name} className="flex items-center gap-1 rounded-full bg-white py-1 pr-1.5 pl-3 text-sm">
            {name}
            <button type="button" aria-label={`Remove ${name}`} className="grid size-5 place-items-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-black" onClick={() => onRemove(name)}>
              <X className="size-3.5" />
            </button>
          </li>
        ))}
        {zone.places.length > 12 && (
          <li>
            <button type="button" className="px-2 py-1 text-sm text-[#2f5bd3]" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `${zone.places.length - 12} more`}
            </button>
          </li>
        )}
      </ul>
      <div className="mt-2.5 flex gap-2">
        <Input
          aria-label={`Add a town to zone ${index + 1}`}
          placeholder="Add a town"
          value={text}
          maxLength={60}
          className="h-10"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="outline" className="h-10 bg-white" disabled={!text.trim()} onClick={add}>
          {typeof from === "number" && from >= 0 ? "Move here" : "Add"}
        </Button>
      </div>
    </div>
  );
}

export function ShopDelivery() {
  const [data, setData] = useState<DeliverySettings | null>();
  const [zones, setZones] = useState<Zone[]>([]);
  const [locale, setLocale] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const show = useRef((next: DeliverySettings | null) => {
    setData(next);
    if (!next) return;
    setZones(toDraft(next));
    setLocale((l) => (next.locales.includes(l as "lv") ? l : next.locales[0]));
  });
  useEffect(() => {
    call().then(show.current, (e: Error) => setError(e.message));
  }, []);
  const dirty = !!data && JSON.stringify(zones) !== JSON.stringify(toDraft(data));
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);

  if (data === undefined) return <p role="status">{error || "Loading…"}</p>;
  // A website without the zones of the delivery block: the general list of ways.
  if (!data) return <DeliveryWays />;
  const at = locale as DeliverySettings["locales"][number];
  const unit = data.sample.replace(/[\d\s.,]+/g, "") || "€";
  const change = (index: number, patch: Partial<Zone>) => {
    setSaved(false);
    setZones(zones.map((z, i) => (i === index ? { ...z, ...patch } : z)));
  };
  // A town belongs to one zone: adding it here takes it out of the other one.
  const addTown = (index: number, name: string) => {
    setSaved(false);
    const same = (p: string) => p.toLowerCase() === name.toLowerCase();
    const known = zones.flatMap((z) => z.places).find(same) ?? name;
    setZones(zones.map((z, i) => ({ ...z, places: i === index ? [known, ...z.places.filter((p) => !same(p))] : z.places.filter((p) => !same(p)) })));
  };
  async function save() {
    setError("");
    const wrong = zones.find((z) => !(z.price.trim() && toNumber(z.price) >= 0) || (z.from.trim() && !(toNumber(z.from) > 0)));
    if (wrong) return setError(`Check the numbers of “${wrong.name[at]}”.`);
    setBusy(true);
    try {
      show.current(
        await call("PUT", {
          stamp: data!.stamp,
          zones: zones.map((z) => ({ ...z, price: toNumber(z.price), from: z.from.trim() && toNumber(z.price) > 0 ? toNumber(z.from) : null })),
        }),
      );
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This did not work. Please try again.");
    }
    setBusy(false);
  }
  return (
    <AdminPanel
      title="Delivery"
      toolbar={
        <>
          <p className="min-w-0 flex-1 basis-60 text-base text-neutral-600">What delivery costs. The website and new orders use it right after you save.</p>
          {data.locales.length > 1 && (
            <Segmented active={locale} onSelect={(id) => setLocale(id as typeof locale)} items={data.locales.map((l) => [l, LOCALE_NAMES[l]])} />
          )}
        </>
      }
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-4 lg:grid-cols-3">
        {zones.map((zone, index) => {
          const free = zone.price.trim() !== "" && toNumber(zone.price) === 0;
          return (
            <section key={index} className={cn(subPanel, "min-w-0 space-y-4 p-5")}>
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", COLORS[index] ?? "bg-neutral-400")} />
                <Input aria-label={`Name of zone ${index + 1}`} className="h-10 font-semibold" maxLength={80} value={zone.name[at] ?? ""} onChange={(e) => change(index, { name: { ...zone.name, [at]: e.target.value } })} />
              </div>
              <Labelled label={`Price, ${unit}`}>
                <Input className="h-10" inputMode="decimal" value={zone.price} onChange={(e) => change(index, { price: e.target.value })} />
              </Labelled>
              <Labelled label={free ? "Always free" : `Free for orders from, ${unit}`}>
                <Input className="h-10" inputMode="decimal" disabled={free} placeholder={free ? "" : "Never free"} value={free ? "" : zone.from} onChange={(e) => change(index, { from: e.target.value })} />
              </Labelled>
              <Labelled label="How fast">
                <Input className="h-10" maxLength={80} value={zone.term[at] ?? ""} onChange={(e) => change(index, { term: { ...zone.term, [at]: e.target.value } })} />
              </Labelled>
              <Towns zone={zone} index={index} zones={zones} onAdd={(name) => addTown(index, name)} onRemove={(name) => change(index, { places: zone.places.filter((p) => p !== name) })} />
            </section>
          );
        })}
      </fieldset>
      <p className="mt-4 text-sm text-neutral-500">The town in the buyer&apos;s address decides the zone. A town that is in no list is judged by its distance from your shop.</p>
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
          <Button variant="ghost" className="h-11 text-neutral-600" onClick={() => { setZones(toDraft(data)); setError(""); }}>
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
