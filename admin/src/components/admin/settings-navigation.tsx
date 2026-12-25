"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccess } from "@/components/admin/access-context";
import { cn } from "@/lib/utils";

export function SettingsNavigation({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { canDesign, isOwner, role } = useAccess();
  if (path === "/dashboard/settings/profile") return children;
  const items = [
    ["Website", "/dashboard/settings/client"],
    ...(canDesign ? [["Website style", "/dashboard/settings/style"]] : []),
    ["Shared blocks", "/dashboard/settings/shared"],
    ["Domain", "/dashboard/settings/domain"],
    ...(role !== "designer" ? [["CRM & Telegram", "/dashboard/settings/crm"]] : []),
    ...(isOwner ? [["Social accounts", "/dashboard/settings/social"], ["Backups", "/dashboard/settings/backups"]] : []),
  ];
  return <div className="space-y-5">
    <nav aria-label="Website settings" className="flex flex-wrap gap-1 rounded-2xl bg-white p-2">
      {items.map(([label, href]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
        className={cn("rounded-lg px-4 py-2.5 text-sm font-medium transition-colors", path === href ? "bg-neutral-900 text-white" : "text-neutral-500 hover:bg-neutral-100 hover:text-black")}>{label}</Link>)}
    </nav>
    {children}
  </div>;
}
