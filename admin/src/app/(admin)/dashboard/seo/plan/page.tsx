import { currentUser } from "@/lib/builder/current-user";
import { SeoPlanScreen } from "@/components/admin/seo-plan";
// SEO Pro: search phrases to agree on (clients and team). BUILDER.md → SEO Pro.
export default async function SeoPlanPage() {
  await currentUser();
  return <SeoPlanScreen />;
}
