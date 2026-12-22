import { AdminPanel } from "@/components/admin/admin-panel";
import { ProfileForm } from "@/components/admin/profile-form";
import { PasswordSettings } from "@/components/admin/password-settings";
import { currentUser } from "@/lib/builder/current-user";

export default async function ProfilePage() {
  const user = await currentUser();
  return <AdminPanel title="Profile" className="space-y-6">
    {user.role === "super-admin" ? <ProfileForm /> : <>
      <div className="rounded-xl bg-neutral-100 p-6">
        <h2 className="font-semibold">{user.name || "Profile"}</h2>
        <p className="mt-2 text-sm text-neutral-500">{user.email}</p>
      </div>
      <PasswordSettings />
    </>}
  </AdminPanel>;
}
