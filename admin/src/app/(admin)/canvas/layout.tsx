import { siteCssHref } from "@/lib/builder/site-css";

export const metadata = { robots: { index: false, follow: false } };
export default function CanvasLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <link rel="stylesheet" href={siteCssHref()} precedence="site-css" />
      {children}
    </>
  );
}
