import { SettingsNavigation } from "@/components/admin/settings-navigation";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <SettingsNavigation>{children}</SettingsNavigation>;
}
