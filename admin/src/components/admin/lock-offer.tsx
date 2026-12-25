"use client";
import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setAppLock, watchAppLock, type AppLock } from "./phone-bridge";

// Phone app: right after the first sign-in it offers the fingerprint (Vova, 2026-12-24). Asked once;
// later it is a switch on "Phone app".
const ASKED = "harbstone-lock-asked";
export function LockOffer() {
  const [lock, setLock] = useState<AppLock | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(
    () =>
      watchAppLock((state) => {
        let before = true;
        try {
          before = !!localStorage.getItem(ASKED);
          if (state.on) localStorage.setItem(ASKED, "1");
        } catch {}
        setAsked(before);
        setLock(state);
      }),
    [],
  );
  if (!lock?.available || lock.on || asked) return null;
  const later = () => {
    try {
      localStorage.setItem(ASKED, "1");
    } catch {}
    setAsked(true);
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" role="dialog" aria-modal="true" aria-labelledby="lock-offer-title">
      <div className="w-full rounded-t-[28px] bg-white px-6 pt-8 pb-8 text-center">
        <Fingerprint className="mx-auto size-14" strokeWidth={1.5} />
        <h2 id="lock-offer-title" className="mt-4 text-2xl font-semibold tracking-tight">
          Sign in with your fingerprint?
        </h2>
        <p className="mx-auto mt-2 max-w-[300px] text-base text-neutral-600">Open the app with one touch. You can switch it off in the menu, “Phone app”.</p>
        <Button className="mt-6 h-12 w-full text-base" onClick={() => setAppLock(true)}>
          Turn on
        </Button>
        <Button variant="ghost" className="mt-2 h-12 w-full text-base" onClick={later}>
          Not now
        </Button>
      </div>
    </div>
  );
}
