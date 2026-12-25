import { PasswordSettings } from "@/components/admin/password-settings";
import { PhoneApp } from "@/components/admin/phone-app";
import { currentUser } from "@/lib/builder/current-user";

export default async function PhoneAppPage() {
  const user = await currentUser();
  return (
    <div className="space-y-4">
      <PhoneApp />
      {/* Staff have no settings: their password is changed here. */}
      {user.areas && <PasswordSettings />}
    </div>
  );
}
