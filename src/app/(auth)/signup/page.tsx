import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SignupForm } from "@/components/auth/signup-form";
import { FormSkeleton } from "@/components/layout/skeletons";
import { safeRedirectPath } from "@/lib/redirect";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <>
      <h1 className="text-3xl font-semibold">Create your account</h1>
      <p className="mt-2 mb-8 text-muted-foreground">
        Then set up a workspace for your team, or join one you were invited to.
      </p>
      <Suspense fallback={<FormSkeleton fields={3} />}>
        <SignupBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SignupBody({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const { callbackUrl, email } = await searchParams;
  const next = typeof callbackUrl === "string" ? safeRedirectPath(callbackUrl) : undefined;
  return (
    <>
      <SignupForm callbackUrl={next} email={typeof email === "string" ? email : undefined} />
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={next ? `/login?callbackUrl=${encodeURIComponent(next)}` : "/login"}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
