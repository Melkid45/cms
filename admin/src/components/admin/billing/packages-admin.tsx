"use client";
import { useEffect, useState } from "react";
import { euro, PACK_IDS, PACKS, PAID_ONCE, setupPrice, type PackId, type PackSetup, type PackPrices, type SitePack } from "@/lib/builder/packs-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectOption } from "@/components/ui/select";
import { rowLine, subPanel } from "@/components/admin/admin-panel";
import { cn } from "@/lib/utils";
// Billing → Packages (owner): prices, clients' wallets, switching packages on and off.
type Data = PackPrices & { sitePacks: SitePack[]; balances: Record<string, number>; sites: { id: string; name: string; companyId: string }[] };
async function call(method: string, body?: unknown): Promise<Data> {
  const response = await fetch(`/api/builder/packs${method === "GET" ? "?all=1" : ""}`, {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export function PackagesAdmin({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [siteId, setSiteId] = useState("");
  const [packId, setPackId] = useState<string>("");
  const [setup, setSetup] = useState<string>("self");
  const [money, setMoney] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    call("GET").then(
      (d) => live && setData(d),
      (e) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, []);
  async function run(method: string, body: unknown, done: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setData(await call(method, body));
      setMessage(done);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <p className="text-sm text-neutral-500">{error || "Loading…"}</p>;
  type Key = "setupFee" | "fullSetup" | "monthly";
  const shown = (id: PackId, key: Key) => prices[`${id}.${key}`] ?? String(data.prices[id][key]);
  const amount = (id: PackId, key: Key) => Number(shown(id, key).replace(",", "."));
  const switchOn = (site: string, id: PackId, kind: PackSetup) => {
    const price = data.prices[id];
    if (confirm(`Switch on ${PACKS[id].name}? ${euro(setupPrice(price, kind) + price.monthly)} is taken from the client's wallet${PAID_ONCE.includes(id) ? ", once" : ": setup and the first month"}.`))
      void run("PATCH", { siteId: site, packId: id, action: "activate", setup: kind }, `${PACKS[id].name} is on.`);
  };
  const balance = (site?: string) => data.balances[data.sites.find((s) => s.id === site)?.companyId || ""] ?? 0;
  const rows = data.sitePacks;
  return (
    <div className="space-y-8">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      <section>
        <h2 className="text-base font-semibold">Clients</h2>
        {!rows.length && <p className="mt-2 text-sm text-neutral-500">No packages yet. They appear here when a client buys one.</p>}
        <ul className="mt-2">
          {rows.map((row) => (
            <li key={row.siteId + row.packId} className={cn(rowLine, "flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm")}>
              <span className="min-w-48 flex-1 font-medium">{data.sites.find((s) => s.id === row.siteId)?.name || row.siteId}</span>
              <span className="w-32">{PACKS[row.packId].name}</span>
              <span className="w-36 text-neutral-500">{row.setup === "full" ? "We set it up" : "Client sets it up"}</span>
              <span className={cn("w-56", row.status === "active" ? "text-emerald-700" : "text-amber-700")}>
                {row.status === "active" ? (PAID_ONCE.includes(row.packId) ? "Active, paid once" : `Active, paid until ${day(row.paidUntil)}`) : "Paused: not enough money"}
              </span>
              <span className="w-32 text-neutral-500">Wallet {euro(balance(row.siteId))}</span>
              <span className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Stop ${PACKS[row.packId].name}? It switches off now, the paid month is not returned.`))
                      void run("PATCH", { siteId: row.siteId, packId: row.packId, action: "stop" }, "Done.");
                  }}
                >
                  Stop
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 grid max-w-4xl gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <div className="grid gap-2">
            <Label htmlFor="pack-site">Website</Label>
            <Select id="pack-site" value={siteId} onValueChange={setSiteId} placeholder="Choose a website">
              {data.sites.map((s) => (
                <SelectOption key={s.id} value={s.id}>
                  {s.name}
                </SelectOption>
              ))}
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="pack-id">Package</Label>
            <Select id="pack-id" value={packId} onValueChange={setPackId} placeholder="Choose a package">
              {PACK_IDS.map((id) => (
                <SelectOption key={id} value={id}>
                  {PACKS[id].name}
                </SelectOption>
              ))}
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="pack-setup">Setup</Label>
            <Select id="pack-setup" value={setup} onValueChange={setSetup}>
              <SelectOption value="self">Client sets it up</SelectOption>
              <SelectOption value="full">We set it up</SelectOption>
            </Select>
          </div>
          <Button disabled={busy || !siteId || !packId} onClick={() => switchOn(siteId, packId as PackId, setup as PackSetup)}>
            Switch on
          </Button>
        </div>
        {siteId && (
          <form
            className="mt-5 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const sum = Number(money.replace(",", "."));
              if (sum && confirm(`${sum > 0 ? "Add" : "Take"} ${euro(Math.abs(sum))} ${sum > 0 ? "to" : "from"} this client's wallet?`))
                void run("PATCH", { siteId, action: "credit", amount: sum, text: "" }, "Wallet updated.").then(() => setMoney(""));
            }}
          >
            <p className="text-sm">
              Wallet of this client
              <span className="block text-xl font-semibold tabular-nums">{euro(balance(siteId))}</span>
            </p>
            <div className="grid gap-2">
              <Label htmlFor="pack-money">Add money you received, €</Label>
              <Input id="pack-money" inputMode="decimal" className="w-52" value={money} onChange={(e) => setMoney(e.target.value)} />
            </div>
            <Button type="submit" variant="outline" disabled={busy || !Number(money.replace(",", "."))}>
              Update wallet
            </Button>
          </form>
        )}
      </section>
      <section className={cn(subPanel, "p-5")}>
        <h2 className="text-base font-semibold">Prices</h2>
        <p className="mt-1 text-sm text-neutral-500">
          {data.confirmed ? "Clients see these prices in Plans. Packages already switched on keep their price." : "Example prices. Set your own: until then clients see them marked as examples."}
        </p>
        <div className="mt-4 grid gap-5 xl:grid-cols-2">
          {PACK_IDS.map((id) => (
            <div key={id} className="grid grid-cols-3 items-end gap-3">
              <p className="col-span-3 text-sm font-medium">{PACKS[id].name}</p>
              {(PAID_ONCE.includes(id) ? (["setupFee"] as const) : (["setupFee", "fullSetup", "monthly"] as const)).map((key) => (
                <div key={key} className="grid gap-1.5">
                  <Label htmlFor={`${id}-${key}`}>{PAID_ONCE.includes(id) ? "Paid once, €" : key === "setupFee" ? "Setup by client, €" : key === "fullSetup" ? "Setup by us, €" : "Per month, €"}</Label>
                  <Input id={`${id}-${key}`} inputMode="decimal" className="bg-white" value={shown(id, key)} onChange={(e) => setPrices({ ...prices, [`${id}.${key}`]: e.target.value })} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <Button
          className="mt-5"
          disabled={busy || PACK_IDS.some((id) => !(amount(id, "setupFee") >= 0) || !(amount(id, "fullSetup") >= 0) || !(amount(id, "monthly") >= 0))}
          onClick={() =>
            void run("PUT", Object.fromEntries(PACK_IDS.map((id) => [id, { setupFee: amount(id, "setupFee"), fullSetup: amount(id, "fullSetup"), monthly: amount(id, "monthly") }])), "Prices saved.")
          }
        >
          Save prices
        </Button>
      </section>
    </div>
  );
}
