import { redirect } from "next/navigation";
import { currentUser } from "@/lib/builder/current-user";
export default async function MarketingPage() {
  const user = await currentUser();
  redirect(user.role === "client" ? "/dashboard/approvals" : "/dashboard/seo");
}
