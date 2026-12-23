"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { euro, PACK_IDS, PACKS, PAID_ONCE, type PackId, type PackPrices, type PackStatus } from "@/lib/builder/packs-shared";
import { Button } from "@/components/ui/button";
import { FINANCE_URL } from "./finance-card";
import { message, send } from "./wallet-balance";
// The client's "Plans" screen: what is included and what can be added. Buying is step by step
// (seo-plan.tsx, buy-pack.tsx).
type Data = PackPrices & { mine: Partial<Record<PackId, PackStatus>>; aiPhotos: boolean };
const card = "flex flex-col rounded-[20px] p-6 sm:p-7";
const included = ["Your website in all its languages", "Title and description in Google, edited by you", "Enquiries, visitors and your own edits"];

function Points({ items, light }: { items: readonly string[]; light?: boolean }) {
  return (
    <ul className="mt-5 flex-1 space-y-2.5 text-sm">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <Check className={`mt-0.5 size-4 shrink-0 ${light ? "" : "text-[#2f5bd3]"}`} />
          {item}
        </li>
      ))}
    </ul>
  );
}
const Active = ({ href }: { href?: string }) => (
  <p className="mt-7 flex h-11 items-center gap-4 text-sm">
    <span className="flex items-center gap-2 font-medium text-emerald-700">
      <Check className="size-4" /> Active
    </span>
    {href && (
      <Link href={href} className="text-neutral-500 underline-offset-4 hover:text-black hover:underline">
        Open
      </Link>
    )}
  </p>
);
export function Plans() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    send<Data>("/api/builder/packs").then(
      (d) => live && setData(d),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!data) return <p role="status">{error || "Loading…"}</p>;
  return (
    <div>
      <h1 className="sr-only">Plans</h1>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <section className={`${card} bg-white`}>
          <h2 className="text-xl font-semibold">Website</h2>
          <p className="mt-1 text-sm text-neutral-500">Everything you need to be online.</p>
          <p className="mt-6 text-2xl font-semibold tracking-tight">Included</p>
          <p className="mt-1 text-sm text-neutral-500">with your hosting</p>
          <Points items={included} />
          <Active />
        </section>
        {data.aiPhotos && (
          <section className={`${card} bg-white`}>
            <h2 className="text-xl font-semibold">AI photos</h2>
            <p className="mt-1 text-sm text-neutral-500">New photos for your products and posts.</p>
            <p className="mt-6 text-2xl font-semibold tracking-tight">Pay per photo</p>
            <p className="mt-1 text-sm text-neutral-500">from your prepaid AI balance</p>
            <Points items={["You see the price before each photo", "Add any amount in your wallet", "Photos are saved to your media library"]} />
            <Active href="/dashboard/catalog" />
          </section>
        )}
        {PACK_IDS.map((id) => {
          const pack = PACKS[id];
          const price = data.prices[id];
          const status = data.mine[id];
          return (
            <section key={id} className={`${card} bg-white`}>
              <h2 className="text-xl font-semibold">{pack.name}</h2>
              <p className="mt-1 text-sm text-neutral-500">{pack.text}</p>
              <p className="mt-6 text-2xl font-semibold tracking-tight">
                {euro(PAID_ONCE.includes(id) ? price.setupFee : price.monthly)}
                <span className="text-sm font-normal tracking-normal text-neutral-500">{PAID_ONCE.includes(id) ? " once" : " a month"}</span>
              </p>
              <p className="mt-1 text-sm text-neutral-500">
                {PAID_ONCE.includes(id) ? "no monthly payment" : `and setup from ${euro(Math.min(price.setupFee, price.fullSetup))}, once`}
              </p>
              <Points items={pack.points} />
              {status === "active" || (id === "seo-basic" && data.mine["seo-pack"]) ? (
                <Active href={pack.href} />
              ) : (
                <Button className="mt-7 h-11 self-start px-6" nativeButton={false} render={<Link href={pack.start} />}>
                  {status === "paused" ? "Paused: add money" : "Start"}
                </Button>
              )}
            </section>
          );
        })}
        <section className={`${card} bg-[#15171c] text-white`}>
          <h2 className="text-xl font-semibold">Harbstone Finance</h2>
          <p className="mt-1 text-sm text-white/85">Accounting as modern as your website.</p>
          <p className="mt-6 text-2xl font-semibold tracking-tight">Separate service</p>
          <p className="mt-1 text-sm text-white/85">with its own account</p>
          <Points light items={["Invoices and bank statements are sorted for you", "Reports are prepared", "With your accountant or ours"]} />
          <Button className="mt-7 h-11 self-start bg-white px-6 text-black hover:bg-white/90" nativeButton={false} render={<a href={FINANCE_URL} target="_blank" rel="noreferrer" />}>
            See Harbstone Finance
          </Button>
        </section>
      </div>
    </div>
  );
}
