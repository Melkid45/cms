import { PageEditor } from "@/components/builder/page-editor";
// The full builder (sections, blocks, SEO). /dashboard/pages/{slug} is the simple click-to-edit view.
export default async function BuildPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return <PageEditor slug={(await params).slug} build />;
}
