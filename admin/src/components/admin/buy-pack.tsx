"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { euro, PACKS, PAID_ONCE, setupPrice, SETUPS, type PackId, type PackPrices, type PackSetup, type PackStatus } from "@/lib/builder/packs-shared";
import { Button } from "@/components/ui/button";
import { Alert, Choice, Flow } from "./flow";
import { TopUp, WaitingTopUps, type WalletData } from "./wallet";
import { message, send, walletChanged } from "./wallet-balance";
// "Who does it" → "Payment" of a paid package. Used inside the SEO steps and for Autoposting.
type Packs = PackPrices & { mine: Partial<Record<PackId, PackStatus>>; balance: number };
const CHOICE: Partial<Record<PackId, { why: string; self: string; full: string }>> = {
  "seo-pack": {
    why: "Both ways give the same result. The difference is who answers the questions.",
    self: "You answer yes or no to search phrases, the system writes the texts",
    full: "Our specialist chooses the phrases and prepares everything",
  },
  autopost: {
    why: "Both ways give the same result. The difference is who prepares the posts at the start.",
    self: "You answer a few questions and say yes or no to ready posts",
    full: "Our specialist sets everything up and prepares the first posts",
  },
};
export function BuyPack({
  packId,
  steps,
  first,
  onBack,
  onDone,
}: {
  packId: PackId;
  steps: string[];
  // Index of the "who does it" step in the progress bar; payment is the next one.
  first: number;
  onBack?: () => void;
  onDone: (setup: PackSetup) => void;
}) {
  const [data, setData] = useState<Packs | null>(null);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [setup, setSetup] = useState<PackSetup>("self");
  const once = PAID_ONCE.includes(packId);
  const [paying, setPaying] = useState(once);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([send<Packs>("/api/builder/packs"), send<WalletData>("/api/builder/wallet")]).then(
      ([packs, money]) => {
        if (!live) return;
        setData(packs);
        setWallet(money);
      },
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!data || !wallet) return <p role="status">{error || "Loading…"}</p>;
  const pack = PACKS[packId];
  const price = data.prices[packId];
  const fee = setupPrice(price, setup);
  const total = fee + price.monthly;
  const missing = Math.round((total - wallet.balance) * 100) / 100;
  const back = (onClick: () => void) => (
    <Button type="button" variant="ghost" className="h-12 px-4 text-neutral-600" onClick={onClick}>
      <ArrowLeft /> Back
    </Button>
  );
  if (data.mine[packId] === "paused")
    return (
      <Flow title={`${pack.name} is paused`} why={`The next month costs ${euro(price.monthly)} and your wallet has ${euro(wallet.balance)}. Add money and it goes on by itself.`}>
        <TopUp need={Math.max(5, Math.round((price.monthly - wallet.balance) * 100) / 100)} onDone={setWallet} />
        <div className="mt-5">
          <WaitingTopUps items={wallet.waiting.filter((w) => w.target === "wallet")} onChange={setWallet} />
        </div>
      </Flow>
    );
  const choice = CHOICE[packId];
  if (!paying && choice)
    return (
      <Flow steps={steps} at={first} title="Who should do it?" why={choice.why}>
        <div className="space-y-3">
          {(["self", "full"] as const).map((kind) => (
            <Choice
              key={kind}
              name="setup"
              selected={setup === kind}
              onSelect={() => setSetup(kind)}
              title={SETUPS[kind].name}
              text={choice[kind]}
              value={euro(setupPrice(price, kind))}
            />
          ))}
        </div>
        <p className="mt-4 text-sm text-neutral-500">
          This is paid once. After that {pack.name} costs {euro(price.monthly)} a month.
        </p>
        <div className="mt-7 flex gap-2">
          <Button className="h-12 px-8 text-base" onClick={() => setPaying(true)}>
            Next
          </Button>
          {onBack && back(onBack)}
        </div>
      </Flow>
    );
  return (
    <Flow
      steps={steps}
      at={first + 1}
      title={missing > 0 ? "Add money to your wallet" : "Check and start"}
      why={
        missing > 0
          ? `You have ${euro(wallet.balance)}. You need ${euro(missing)} more to start.`
          : `We take ${euro(total)} from your wallet. You have ${euro(wallet.balance)}.`
      }
    >
      <dl className="mb-7 space-y-2.5 rounded-2xl bg-[#f5f5f5] p-5 text-sm">
        <div className="flex justify-between gap-4">
          <dt>{once ? `${pack.name}, paid once` : `Setup, once (${SETUPS[setup].name.toLowerCase().replace(/^i /, "I ")})`}</dt>
          <dd className="font-medium tabular-nums">{euro(fee)}</dd>
        </div>
        {!once && (
          <div className="flex justify-between gap-4">
            <dt>First month of {pack.name}</dt>
            <dd className="font-medium tabular-nums">{euro(price.monthly)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 pt-1 text-base font-semibold">
          <dt>Together</dt>
          <dd className="tabular-nums">{euro(total)}</dd>
        </div>
      </dl>
      {missing > 0 ? (
        <>
          {wallet.waiting.some((w) => w.target === "wallet") ? (
            <WaitingTopUps items={wallet.waiting.filter((w) => w.target === "wallet")} onChange={setWallet} />
          ) : (
            <TopUp need={Math.max(5, missing)} onDone={setWallet} />
          )}
          <div className="mt-3">{once ? onBack && back(onBack) : back(() => setPaying(false))}</div>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <Button
              className="h-12 px-8 text-base"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await send("/api/builder/packs", { packId, setup });
                  walletChanged();
                  onDone(setup);
                } catch (e) {
                  setError(message(e));
                  setBusy(false);
                }
              }}
            >
              {busy ? "Starting…" : `Pay ${euro(total)} and start`}
            </Button>
            {once ? onBack && back(onBack) : back(() => setPaying(false))}
          </div>
          <p className="mt-4 text-sm text-neutral-500">
            {once
              ? "You pay once. There is no monthly payment."
              : `Then ${euro(price.monthly)} is taken from the wallet every month. If there is not enough, ${pack.name} is paused and your website keeps working.`}
            {once && !data.confirmed && <span className="text-amber-700"> Example price, not final yet.</span>}
          </p>
        </>
      )}
      <Alert text={error} />
    </Flow>
  );
}

const STEPS = ["Who does it", "Payment", "Ready"];
export function AutopostFlow() {
  const router = useRouter();
  const [at, setAt] = useState<"buy" | PackSetup>("buy");
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    send<Packs>("/api/builder/packs").then(
      (d) => {
        if (!live) return;
        setOn(d.mine.autopost === "active");
      },
      () => live && setOn(false),
    );
    return () => {
      live = false;
    };
  }, []);
  if (on === null) return <p role="status">Loading…</p>;
  const toPosts = (label: string) => (
    <Button className="h-12 px-8 text-base" nativeButton={false} render={<Link href="/dashboard/social/auto" />}>
      {label}
    </Button>
  );
  if (at === "self" || at === "full" || on)
    return (
      <Flow
        steps={STEPS}
        at={2}
        title="Autoposting is on"
        why={at === "full" ? "Our team contacts you, connects your accounts and prepares the first posts. You do not need to do anything." : "Now tell us what to post and how often. It takes a minute, and we prepare the posts."}
      >
        {toPosts(at === "full" ? "See my posts" : "Next")}
      </Flow>
    );
  return <BuyPack packId="autopost" steps={STEPS} first={0} onBack={() => router.push("/dashboard/social")} onDone={setAt} />;
}
