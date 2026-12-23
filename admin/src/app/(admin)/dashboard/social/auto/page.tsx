import { currentUser } from "@/lib/builder/current-user";
import { Autopilot } from "@/components/admin/social/autopilot";
// Autoposting: wishes, ready posts to agree on, what went out. BUILDER.md → Autoposting plan.
export default async function AutopilotPage() {
  await currentUser();
  return <Autopilot />;
}
