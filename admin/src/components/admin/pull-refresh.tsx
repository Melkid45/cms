"use client";
import { useEffect, useRef } from "react";
import { RotateCw } from "lucide-react";
import { inPhoneApp } from "./phone-bridge";

// Pull the screen down to load it again, in the phone app and in the web app on an iPhone.
// Browsers and the web app on Android have their own.
const needed = () => inPhoneApp() || (navigator as unknown as { standalone?: boolean }).standalone === true;
const ENOUGH = 70;
// A scrolled list, a window over the page or a drawing area under the finger: the pull is theirs.
function taken(target: EventTarget | null) {
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (el.scrollTop > 0 || style.position === "fixed" || style.touchAction === "none" || el.matches("input[type=range], .leaflet-container")) return true;
  }
  return document.body.style.overflow === "hidden";
}

export function PullRefresh({ page }: { page: string }) {
  const sign = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!needed()) return;
    let start: { x: number; y: number } | null = null, pulled = 0, typed = false, loading = false;
    const show = (distance: number, moving: boolean) => {
      const el = sign.current;
      if (!el) return;
      el.style.transition = moving ? "none" : "transform 0.2s, opacity 0.2s";
      el.style.transform = `translateY(${distance - 48}px)`;
      el.style.opacity = String(Math.min(1, distance / ENOUGH));
      (el.firstElementChild as SVGElement).style.transform = `rotate(${distance * 3}deg)`;
    };
    const down = (event: TouchEvent) => {
      start = !loading && event.touches.length === 1 && window.scrollY <= 0 && !taken(event.target) ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
      pulled = 0;
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const x = event.touches[0].clientX - start.x, y = event.touches[0].clientY - start.y;
      if (event.touches.length > 1 || (!pulled && (y < 0 || Math.abs(x) > Math.abs(y)))) {
        start = null;
        if (pulled) show(0, false);
        return;
      }
      if (y < 8 && !pulled) return;
      if (event.cancelable) event.preventDefault();
      pulled = Math.max(1, Math.min(110, y * 0.5));
      show(pulled, true);
    };
    const up = (event: TouchEvent) => {
      if (!start) return;
      start = null;
      const enough = event.type === "touchend" && pulled >= ENOUGH;
      if (!enough || (typed && !window.confirm("Refresh? What you typed and did not save will be lost."))) return show(0, false);
      loading = true;
      show(ENOUGH, false);
      sign.current?.firstElementChild?.classList.add("animate-spin");
      window.location.reload();
    };
    const input = (event: Event) => {
      if (!(event.target as HTMLElement).matches("[type=search], [type=checkbox], [type=radio]")) typed = true;
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", up);
    document.addEventListener("touchcancel", up);
    document.addEventListener("input", input);
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", up);
      document.removeEventListener("input", input);
    };
    // A new screen starts with nothing typed.
  }, [page]);
  return (
    <div ref={sign} aria-hidden className="pointer-events-none fixed left-1/2 top-2 z-30 grid size-11 -translate-x-1/2 place-items-center rounded-full bg-white opacity-0 shadow-[0_4px_16px_rgb(0_0_0/0.14)] lg:hidden">
      <RotateCw className="size-5" />
    </div>
  );
}
