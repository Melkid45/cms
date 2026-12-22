import { redirect } from "next/navigation";
export default function LegacySettingsPage() {
  redirect("/dashboard/settings/client#email");
}
