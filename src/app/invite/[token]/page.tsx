import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/skeletons";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { AcceptInviteButton } from "@/components/onboarding/accept-invite-button";
import { Button } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { previewInvitation } from "@/services/invitation.service";

export const metadata: Metadata = { title: "Join a workspace", robots: { index: false } };

const PROBLEMS = {
  invalid: {
    title: "This invite link doesn't work",
    body: "It may have been revoked or mistyped. Ask the person who invited you for a new link.",
  },
  expired: {
    title: "This invite link has expired",
    body: "Invite links last 7 days. Ask the person who invited you to send a new one.",
  },
  used: {
    title: "This invite link was already used",
    body: "If that was you, sign in to reach the workspace.",
  },
} as const;

export default function Page({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invite params={params} />
    </Suspense>
  );
}

async function Invite({ params }: Pick<PageProps<"/invite/[token]">, "params">) {
  const { token } = await params;
  const [invite, user] = await Promise.all([previewInvitation(token), getSessionUser()]);
  const here = `/invite/${encodeURIComponent(token)}`;

  return (
    <div className="flex min-h-dvh flex-col px-6 py-8 sm:px-12">
      <Logo />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
        {invite.status !== "valid" ? (
          <>
            <h1 className="text-3xl font-semibold">{PROBLEMS[invite.status].title}</h1>
            <p className="mt-3 text-muted-foreground">{PROBLEMS[invite.status].body}</p>
            <Button asChild variant="outline" size="lg" className="mt-8 h-10 w-fit">
              <Link href={user ? "/" : "/login"}>{user ? "Go to SupportFlow" : "Sign in"}</Link>
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-semibold">Join {invite.organizationName}</h1>
            <p className="mt-3 text-muted-foreground">
              You&apos;ve been invited as {/^[AEIOU]/.test(ROLE_LABELS[invite.role]) ? "an" : "a"}{" "}
              <span className="font-medium text-foreground">{ROLE_LABELS[invite.role]}</span>. The invitation is for{" "}
              <span className="font-medium text-foreground">{invite.email}</span>.
            </p>

            <div className="mt-8">
              {!user ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Button asChild size="lg" className="h-10">
                    <Link href={`/signup?callbackUrl=${encodeURIComponent(here)}&email=${encodeURIComponent(invite.email)}`}>
                      Create account
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg" className="h-10">
                    <Link href={`/login?callbackUrl=${encodeURIComponent(here)}`}>Sign in</Link>
                  </Button>
                </div>
              ) : user.email !== invite.email ? (
                <p role="alert" className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">
                  You&apos;re signed in as {user.email}. Sign out and sign in as {invite.email} to accept.
                </p>
              ) : (
                <AcceptInviteButton token={token} organizationName={invite.organizationName} />
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
