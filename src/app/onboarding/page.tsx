import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/skeletons";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { CreateWorkspaceForm } from "@/components/onboarding/create-workspace-form";
import { resolveTenant, requireUserPage } from "@/lib/tenant/context";
import { signOutAction } from "@/actions/workspace";

export const metadata: Metadata = { title: "Create a workspace" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}

async function Onboarding() {
  const user = await requireUserPage();
  const tenant = await resolveTenant();
  const hasWorkspace = tenant.status === "ok";

  return (
    <div className="flex min-h-dvh flex-col px-6 py-8 sm:px-12">
      <div className="flex items-center justify-between gap-4">
        <Logo />
        {hasWorkspace ? (
          <Link href="/dashboard" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Back to {tenant.context.organization.name}
          </Link>
        ) : (
          <form action={signOutAction}>
            <button type="submit" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
              Sign out
            </button>
          </form>
        )}
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
        <h1 className="text-3xl font-semibold">
          {hasWorkspace ? "Create another workspace" : `Welcome, ${user.name.split(" ")[0]}`}
        </h1>
        <p className="mt-2 mb-8 text-muted-foreground">
          A workspace holds one company&apos;s conversations, team and knowledge base. You&apos;ll be its owner.
        </p>
        <CreateWorkspaceForm />
        {!hasWorkspace && (
          <p className="mt-8 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
            Joining a team instead? Open the invite link your admin sent you while signed in as{" "}
            <span className="font-medium text-foreground">{user.email}</span>.
          </p>
        )}
      </main>
    </div>
  );
}
