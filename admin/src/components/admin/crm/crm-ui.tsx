"use client";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Segmented } from "@/components/admin/admin-panel";
import { STATUS_LABELS, type ContactStatus } from "@/lib/builder/crm/shared";

export const card = "rounded-[20px] bg-white";
export const field =
  "h-11 w-full rounded-xl grey-field px-3.5 text-base outline-none placeholder:text-neutral-400 focus:shadow-[0_0_0_2px_rgb(0_0_0/0.8)]";
export const label = "mb-1.5 block text-sm text-neutral-600";

const tabs = [
  ["/dashboard/crm", "Customers"],
  ["/dashboard/crm/pipeline", "Deals"],
  ["/dashboard/crm/tasks", "Tasks"],
  ["/dashboard/settings/crm", "Settings"],
] as const;
export function CrmTabs({ overdue = 0 }: { overdue?: number }) {
  const pathname = usePathname();
  const active = tabs.slice(1).find(([href]) => pathname.startsWith(href))?.[0] ?? tabs[0][0];
  return (
    <Segmented
      className="max-sm:w-full max-sm:overflow-x-auto"
      active={active}
      items={tabs.map(([href, name]) => [
        href,
        name === "Tasks" && overdue > 0 ? (
          <>
            {name}
            <span className="ml-2 rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">{overdue}</span>
          </>
        ) : (
          name
        ),
        href,
      ])}
    />
  );
}

const statusTone: Record<ContactStatus, string> = {
  lead: "bg-amber-50 text-amber-800",
  active: "bg-sky-50 text-sky-800",
  customer: "bg-emerald-50 text-emerald-800",
  inactive: "bg-neutral-100 text-neutral-500",
};
export function StatusPill({ status }: { status: ContactStatus }) {
  return (
    <span className={cn("inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium", statusTone[status])}>
      {STATUS_LABELS[status]}
    </span>
  );
}
export function Tag({ children }: { children: React.ReactNode }) {
  return <span className="inline-block rounded-full bg-[#fff] px-2.5 py-1 text-xs text-neutral-700">{children}</span>;
}

export function Dialog({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  // On the body, not in the panel: the panel's animation would cut the window at its edge.
  return createPortal(
    <div
      className="admin-surface admin-soft-lines fixed inset-0 z-100 flex overflow-y-auto bg-black/20 p-4"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={title}
        className={cn("m-auto w-full rounded-[20px] bg-[#fff] p-5 sm:p-6", wide ? "max-w-3xl" : "max-w-md")}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-black"
          >
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
export function ErrorLine({ error }: { error: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  );
}
