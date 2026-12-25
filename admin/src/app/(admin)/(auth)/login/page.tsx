import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthFrame } from "@/components/auth/auth-frame";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthFrame
      title="Welcome back"
      description="Sign in to your website account."
    >
      <AuthForm mode="login" />
      <p className="mt-6 text-center text-sm text-neutral-600">
        No website with us yet?{" "}
        <Link href="/order" className="font-medium text-black underline underline-offset-4">
          Order a website
        </Link>
      </p>
    </AuthFrame>
  );
}
