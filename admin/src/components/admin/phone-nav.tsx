"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Menu } from "lucide-react";
import { cn } from "@/lib/utils";

// Phones, like the other Harbstone apps (Vova, 2026-12-24): a bar at the bottom, and the desktop
// menu slides in from the left. The "Back" of the phone closes the menu.
export function usePhoneMenu() {
  const [open, setOpen] = useState(false);
  const show = () => {
    window.history.pushState(null, "", window.location.href);
    setOpen(true);
  };
  // Takes away the step that show() added.
  const hide = useCallback(() => window.history.back(), []);
  useEffect(() => {
    if (!open) return;
    const back = () => setOpen(false);
    const key = (event: KeyboardEvent) => event.key === "Escape" && hide();
    window.addEventListener("popstate", back);
    window.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
    };
  }, [open, hide]);
  const from = useRef<{ x: number; y: number } | null>(null);
  // A swipe to the left closes the menu.
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => {
      from.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    },
    onTouchEnd: (event: React.TouchEvent) => {
      const start = from.current, end = event.changedTouches[0];
      from.current = null;
      if (open && start && start.x - end.clientX > 60 && Math.abs(start.y - end.clientY) < 60) hide();
    },
  };
  // A link in the menu replaces the added step, so the menu only has to disappear.
  // take(): opens in place of another open menu and uses the step that one added.
  return { open, show, take: () => setOpen(true), hide, followed: () => setOpen(false), swipe };
}

export type Tab = { href: string; label: string; icon: typeof Bell; active: boolean };
const tab = "relative grid h-full flex-1 place-items-center text-neutral-500";

export function PhoneBar({ tabs, site, unread, onNotifications, menuOpen, onMenu }: {
  // Two before the circle, one after it.
  tabs: Tab[];
  site: { name: string; initials: string; onOpen: () => void };
  unread: number;
  onNotifications: () => void;
  menuOpen: boolean;
  onMenu: () => void;
}) {
  const link = (item: Tab) => (
    <Link key={item.href} href={item.href} aria-label={item.label} aria-current={item.active ? "page" : undefined} className={cn(tab, item.active && "text-black")}>
      <item.icon className="size-6" strokeWidth={item.active ? 2.1 : 1.7} />
    </Link>
  );
  return (
    // Hidden while the keyboard is open: the field needs the space.
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgb(0_0_0/0.06)] lg:hidden [@media(max-height:500px)_and_(max-width:500px)]:hidden [@media(max-height:500px)]:[body:has(:is(input:not([type=checkbox]),textarea):focus)_&]:hidden">
      <div className="flex h-16 items-center">
        {tabs.slice(0, 2).map(link)}
        <button type="button" aria-label={`Companies and websites, now ${site.name}`} aria-haspopup="dialog" onClick={site.onOpen} className={tab}>
          <span className="grid size-11 place-items-center rounded-full bg-white text-sm font-semibold text-black shadow-[0_0_0_1px_#e2e2e2]">{site.initials}</span>
        </button>
        {tabs[2] ? (
          link(tabs[2])
        ) : (
          <button type="button" aria-label="Notifications" onClick={onNotifications} className={tab}>
            <Bell className="size-6" strokeWidth={1.7} />
          </button>
        )}
        <button type="button" aria-label={unread ? `Menu, ${unread} unread notifications` : "Menu"} aria-expanded={menuOpen} onClick={onMenu} className={tab}>
          <span className="relative">
            <Menu className="size-6" strokeWidth={1.7} />
            {unread > 0 && <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-red-600 ring-2 ring-white" />}
          </span>
        </button>
      </div>
    </nav>
  );
}
