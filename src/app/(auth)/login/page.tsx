import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { FormSkeleton } from "@/components/layout/skeletons";
import { safeRedirectPath } from "@/lib/redirect";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-3xl font-semibold">Sign in</h1>
      <p className="mt-2 mb-8 text-muted-foreground">Pick up where your team left off.</p>
      <Suspense fallback={<FormSkeleton fields={2} />}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
      <details className="mt-10 rounded-lg border bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Trying the demo?</summary>
        <p className="mt-2 text-muted-foreground">
          Sign in as <code className="font-mono text-foreground">owner@acme.test</code> or{" "}
          <code className="font-mono text-foreground">agent@acme.test</code> with password{" "}
          <code className="font-mono text-foreground">Demo@12345</code>.
        </p>
      </details>
    </>
  );
}

async function LoginBody({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { callbackUrl } = await searchParams;
  const next = typeof callbackUrl === "string" ? safeRedirectPath(callbackUrl) : undefined;
  return (
    <>
      <LoginForm callbackUrl={next} />
      <p className="mt-6 text-sm text-muted-foreground">
        New to SupportFlow?{" "}
        <Link
          href={next ? `/signup?callbackUrl=${encodeURIComponent(next)}` : "/signup"}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
