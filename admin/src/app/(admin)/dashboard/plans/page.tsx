import { currentUser } from "@/lib/builder/current-user";
import { Plans } from "@/components/admin/plans";
// Paid packages of the selected website, as the client sees them.
export default async function PlansPage() {
  await currentUser();
  return <Plans />;
}
