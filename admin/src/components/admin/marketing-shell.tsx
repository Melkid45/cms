"use client";
import { usePathname } from "next/navigation";
import { useAccess } from "./access-context";
import { Segmented } from "./admin-panel";
import { marketingTabs } from "@/lib/builder/admin-navigation";

export function MarketingShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { role } = useAccess();
  const tabs = marketingTabs(role);
  const active =
    [...tabs]
      .sort((a, b) => b[2].length - a[2].length)
      .find(
        ([, , href]) => path === href || path.startsWith(href + "/"),
      )?.[0] || tabs[0][0];
  return (
    <div className="space-y-5">
      <div className="overflow-x-auto">
        <Segmented
          items={tabs}
          active={active}
          className="w-max min-w-full sm:min-w-0"
        />
      </div>
      {children}
    </div>
  );
}
