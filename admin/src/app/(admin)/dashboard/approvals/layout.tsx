import { MarketingShell } from "@/components/admin/marketing-shell";
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <MarketingShell>{children}</MarketingShell>;
}
