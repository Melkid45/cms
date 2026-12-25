import { currentUser } from "@/lib/builder/current-user";
import { WalletScreen } from "@/components/admin/wallet";
// The client's wallet: balance, top-up, history.
export default async function WalletPage() {
  await currentUser();
  return <WalletScreen />;
}
