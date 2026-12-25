"use client";
import { useEffect, useState } from "react";
import { euro, TOP_UP, TOP_UPS, type WalletEntry } from "@/lib/builder/packs-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Alert } from "./flow";
import { message, send, walletChanged } from "./wallet-balance";
// The client's wallet: how much there is, add money, what it was spent on. BUILDER.md → Wallet.
interface Waiting {
  id: string;
  number: string;
  amount: number;
  target: "wallet" | "ai";
}
export interface WalletData {
  balance: number;
  entries: WalletEntry[];
  waiting: Waiting[];
  ai?: { balance: number } | null;
}
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

export function TopUp({
  target = "wallet",
  need,
  onDone,
}: {
  target?: "wallet" | "ai";
  // The exact amount that is missing for the thing being bought.
  need?: number;
  onDone: (data: WalletData) => void;
}) {
  const presets = need ? [need, ...[...TOP_UPS, 300, 500, 1000].filter((n) => n > need)].slice(0, 4) : TOP_UPS;
  const [chosen, setChosen] = useState<number | null>(need ?? 50);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = chosen ?? Number(own.replace(",", "."));
  const valid = amount >= TOP_UP.min && amount <= TOP_UP.max;
  async function pay() {
    setBusy(true);
    setError("");
    try {
      const data = await send<WalletData & { url?: string }>("/api/builder/wallet", { action: "topup", amount, target });
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      onDone(data);
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) void pay();
      }}
    >
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {presets.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={chosen === n}
            onClick={() => setChosen(n)}
            className={cn("h-14 rounded-2xl text-lg font-semibold transition-colors", chosen === n ? "bg-[#2f5bd3] text-white" : "bg-[#f5f5f5] hover:bg-neutral-200/70")}
          >
            {euro(n)}
          </button>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-3 rounded-2xl bg-[#f5f5f5] py-2 pr-2 pl-5 text-sm">
        <span className="flex-1">Another amount, €</span>
        <Input
          inputMode="decimal"
          placeholder="75"
          value={own}
          onFocus={() => setChosen(null)}
          onChange={(event) => {
            setChosen(null);
            setOwn(event.target.value);
          }}
          className="h-10 w-28 bg-white text-right text-base"
        />
      </label>
      <Button type="submit" className="mt-5 h-12 w-full px-6 text-base sm:w-auto" disabled={busy || !valid}>
        {busy ? "One moment…" : valid ? `Add ${euro(amount)}` : `From ${euro(TOP_UP.min)} to ${euro(TOP_UP.max)}`}
      </Button>
      <Alert text={error} />
    </form>
  );
}

// Unpaid top-ups: what to pay, and what happens next.
export function WaitingTopUps({ items, onChange }: { items: Waiting[]; onChange: (data: WalletData) => void }) {
  const [error, setError] = useState("");
  if (!items.length) return null;
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-amber-50 px-5 py-4 text-sm">
          <p className="min-w-0 flex-1 basis-56">
            <span className="font-semibold">
              {euro(item.amount)} is on its way{item.target === "ai" ? " to your AI photos" : ""}
            </span>
            <span className="block text-neutral-600">
              Invoice {item.number}. We contact you about the payment; the money appears here right after it.
            </span>
          </p>
          <button
            type="button"
            className="text-neutral-500 underline-offset-4 hover:text-black hover:underline"
            onClick={() =>
              void send<WalletData>("/api/builder/wallet", { action: "cancel", id: item.id }).then(onChange, (e) => setError(message(e)))
            }
          >
            Cancel
          </button>
        </div>
      ))}
      <Alert text={error} />
    </div>
  );
}

export function WalletScreen() {
  const [data, setData] = useState<WalletData | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<"" | "wallet" | "ai">("");
  useEffect(() => {
    let live = true;
    send<WalletData>("/api/builder/wallet").then(
      (d) => live && setData(d),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!data) return <p role="status">{error || "Loading…"}</p>;
  const update = (next: WalletData) => {
    // The short answer after a top-up has no AI balance: keep the one on the screen.
    setData({ ...next, ai: next.ai ?? data.ai });
    setAdding("");
    walletChanged();
  };
  const pot = (target: "wallet" | "ai", title: string, balance: number, text: string) => (
    <section className="rounded-[20px] bg-white p-6 sm:p-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 className="text-base text-neutral-600">{title}</h2>
          <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">{euro(balance)}</p>
          <p className="mt-3 text-sm text-neutral-500">{text}</p>
        </div>
        {adding !== target && (
          <Button className="h-12 px-6 text-base" onClick={() => setAdding(target)}>
            Add money
          </Button>
        )}
      </div>
      {adding === target && (
        <div className="mt-8">
          <h3 className="mb-4 text-lg font-semibold">How much do you want to add?</h3>
          <TopUp target={target} onDone={update} />
        </div>
      )}
    </section>
  );
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Wallet</h1>
      {pot("wallet", "Your wallet", data.balance, "Pays for SEO Pro and Autoposting, once a month.")}
      {data.ai && pot("ai", "AI photos", data.ai.balance, "Pays for new photos. You see the price before each one.")}
      <WaitingTopUps items={data.waiting} onChange={update} />
      <section className="rounded-[20px] bg-white p-6 sm:p-10">
        <h2 className="text-lg font-semibold">What happened</h2>
        {!data.entries.length && <p className="mt-3 text-sm text-neutral-500">Nothing yet. Top-ups and payments appear here.</p>}
        <ul className="mt-3 space-y-3 text-sm">
          {data.entries.map((entry) => (
            <li key={entry.id} className="flex items-baseline gap-4">
              <span className="min-w-0 flex-1">
                {entry.text}
                <span className="block text-xs text-neutral-500">{day(entry.at)}</span>
              </span>
              <span className={cn("font-medium tabular-nums", entry.amount > 0 && "text-emerald-700")}>
                {entry.amount > 0 ? "+" : "−"}
                {euro(Math.abs(entry.amount))}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
