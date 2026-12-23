"use client";
import { useEffect, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
// The balance in the client's menu; screens that move money call walletChanged().
const EVENT = "cms:wallet";
export const walletChanged = () => window.dispatchEvent(new Event(EVENT));
export function useWalletBalance(enabled: boolean) {
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () =>
      fetch(withSite("/api/builder/wallet?view=balance"), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => live && data && setBalance(data.balance))
        .catch(() => {});
    void load();
    window.addEventListener(EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
    };
  }, [enabled]);
  return balance;
}
export async function send<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(withSite(path), {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
