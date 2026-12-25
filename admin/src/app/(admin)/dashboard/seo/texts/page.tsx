import { currentUser } from "@/lib/builder/current-user";
import { SeoTexts } from "@/components/admin/seo-texts";
// Titles and descriptions in Google, free on every website. BUILDER.md → SEO Basic and SEO Pro.
export default async function SeoTextsPage() {
  await currentUser();
  return <SeoTexts />;
}
