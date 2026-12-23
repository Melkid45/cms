"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// One admin screen = (optional KPI tiles +) ONE white container whose first line is the
// toolbar: tabs, filter chips, search, sort and action buttons. No visible page title: the
// sidebar shows where you are (Vova, 2026-11-22). The title stays for screen readers.
export function AdminPanel({
  title,
  toolbar,
  children,
  className,
}: {
  title: string;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("admin-panel rise-in min-w-0 rounded-[20px] bg-white p-5 sm:p-6", className)}
    >
      <h1 className="sr-only">{title}</h1>
      {toolbar && <Toolbar>{toolbar}</Toolbar>}
      {children}
    </section>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center gap-2.5">{children}</div>;
}

// Search of a list and the square buttons next to it: one size on every screen, 44 px like the
// segmented control (Vova, 2026-12-23).
export function SearchField({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative min-w-48 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-400" />
      <Input aria-label={label} className="h-11 rounded-2xl pl-10" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
export const iconButton = "grid size-11 shrink-0 place-items-center rounded-xl bg-[#f5f5f5] text-neutral-700 hover:bg-[#efefef] hover:text-black";

// Grouped content inside the container: a light grey sub-panel, no frame.
export const subPanel = "rounded-2xl bg-[#f5f5f5]";
// Records in a list: a very soft divider between rows, none after the last one. The only
// lines in the admin (Vova, 2026-11-22).
export const rowLine = "border-b border-[#efefef] last:border-b-0";
// 44 px chips: only for choosing several things at once. One of several = Segmented.
export const chip = (active: boolean) =>
  cn(
    "inline-flex h-11 items-center rounded-xl px-4 text-sm font-medium transition-colors",
    active ? "bg-black text-white" : "bg-[#f5f5f5] text-neutral-700 hover:bg-[#efefef]",
  );

// Segmented control (Vova's reference, 2026-11-22): light grey rounded track, the active
// tab is a white pill with a very soft shadow, tabs share the width. Used for every section
// switch in the admin: Orders / Change requests, Pages / Trash, Billing, client popup.
export function Segmented({
  items,
  active,
  onSelect,
  tall,
  onGrey,
  className,
}: {
  items: readonly (readonly [id: string, label: React.ReactNode, href?: string])[];
  active: string;
  onSelect?: (id: string) => void;
  // 48 px (client popup); toolbars use 44 px.
  tall?: boolean;
  // The switch stands on a grey sub-panel or the page background: a darker track.
  onGrey?: boolean;
  className?: string;
}) {
  const item = (id: string) =>
    cn(
      "flex flex-1 items-center justify-center rounded-xl px-4 text-sm font-medium whitespace-nowrap transition-colors",
      active === id
        ? "bg-[#fff] text-black shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
        : "text-neutral-500 hover:text-black",
    );
  return (
    <div
      role="tablist"
      className={cn("flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1 [scrollbar-width:none]", onGrey ? "bg-[#e4e4e4]" : "bg-[#f5f5f5]", tall ? "h-12" : "h-11", className)}
    >
      {items.map(([id, label, href]) =>
        href ? (
          <Link key={id} href={href} role="tab" aria-selected={active === id} className={item(id)}>
            {label}
          </Link>
        ) : (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active === id}
            onClick={() => onSelect?.(id)}
            className={item(id)}
          >
            {label}
          </button>
        ),
      )}
    </div>
  );
}

// Section tabs as links (e.g. Orders / Change requests).
export function PanelTabs({
  tabs,
  active,
}: {
  tabs: readonly (readonly [id: string, label: string, href: string])[];
  active: string;
}) {
  return <Segmented items={tabs} active={active} />;
}
