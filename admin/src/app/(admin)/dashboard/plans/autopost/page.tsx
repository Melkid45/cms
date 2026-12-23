import { currentUser } from "@/lib/builder/current-user";
import { AutopostFlow } from "@/components/admin/buy-pack";
// Autoposting step by step: what it is, who does it, payment, ready.
export default async function AutopostPage() {
  await currentUser();
  return <AutopostFlow />;
}
