"use client";
import { useSyncExternalStore } from "react";
import { ArrowRight, X } from "lucide-react";
// Harbstone Finance (Vova, 2026-12-23): our accounting service, offered to website clients. Closing it
// hides it in this browser.
export const FINANCE_URL = "https://harbstone.finance/en";
const KEY = "harbstone-finance-closed";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const closed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
export function FinanceCard() {
  const hidden = useSyncExternalStore(subscribe, closed, () => true);
  if (hidden) return null;
  return (
    <section className="relative flex flex-wrap items-center gap-x-8 gap-y-4 rounded-[20px] bg-[#15171c] p-6 pr-14 text-white">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-base font-semibold">Need accounting as modern as your website?</h2>
        <p className="mt-1 text-sm leading-6 text-white/85">
          Harbstone Finance sorts your invoices and bank statements and prepares the reports. With your accountant or ours.
        </p>
      </div>
      <a
        href={FINANCE_URL}
        target="_blank"
        rel="noreferrer"
        className="flex h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-medium text-black hover:bg-white/90"
      >
        See Harbstone Finance <ArrowRight className="size-4" />
      </a>
      <button
        type="button"
        aria-label="Close"
        className="absolute top-3 right-3 grid size-9 place-items-center rounded-lg text-white/85 hover:text-white"
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1");
          } catch {}
          listeners.forEach((fn) => fn());
        }}
      >
        <X className="size-4" />
      </button>
    </section>
  );
}
