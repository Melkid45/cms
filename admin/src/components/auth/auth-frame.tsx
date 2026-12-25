import Link from "next/link";
import Image from "next/image";
import { BrandLogo } from "@/components/admin/brand-logo";

type AuthFrameProps = {
  children: React.ReactNode;
  title: string;
  description: string;
};

export function AuthFrame({
  children,
  title,
  description,
}: AuthFrameProps) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[minmax(360px,0.86fr)_1.14fr]">
      <aside className="subtle-grid relative hidden min-h-screen overflow-hidden bg-black px-12 py-10 text-white lg:flex lg:flex-col">
        <Link
          href="/"
          className="flex w-fit items-center gap-3"
          aria-label="Harbstone CMS"
        >
          <Image
            src="/brand/harbstone-white.svg"
            alt="Harbstone"
            width={252}
            height={42}
            unoptimized
            loading="eager"
            className="h-9 w-auto"
          />
        </Link>

        <div className="my-auto max-w-lg py-20">
          <h2 className="text-balance text-5xl font-medium leading-[1.08] tracking-[-0.045em] xl:text-6xl">
            Your website, orders and customers in one place.
          </h2>
        </div>

      </aside>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <div className="rise-in w-full max-w-[420px]">
          <BrandLogo className="mb-10 h-7 w-auto lg:hidden" />
          <h1 className="text-3xl font-semibold tracking-[-0.035em] sm:text-[2.5rem]">
            {title}
          </h1>
          <p className="mt-3 max-w-sm text-sm leading-6 text-neutral-500">
            {description}
          </p>
          <div className="mt-9">{children}</div>
        </div>
      </section>
    </main>
  );
}
