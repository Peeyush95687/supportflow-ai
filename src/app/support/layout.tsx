import Link from "next/link";
import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { signOutAction } from "@/actions/workspace";
import { WorkspaceSwatch } from "@/components/layout/workspace-switcher";
import { Bone } from "@/components/layout/skeletons";
import { LiveUpdatesProvider } from "@/components/live/live-updates";
import { requireTenantPage } from "@/lib/tenant/context";

/** Customer portal frame. Pages run their own tenant checks. */
export default function SupportLayout({ children }: LayoutProps<"/support">) {
  return (
    <div className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Suspense fallback={<Bone className="h-8 w-48" />}>
            <Brand />
          </Suspense>
          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
        </div>
      </header>
      {/* Agent replies and status changes appear without a reload. */}
      <LiveUpdatesProvider>
        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">{children}</main>
      </LiveUpdatesProvider>
    </div>
  );
}

async function Brand() {
  const ctx = await requireTenantPage();
  return (
    <Link
      href="/support"
      className="flex min-w-0 items-center gap-3 rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <WorkspaceSwatch name={ctx.organization.name} color={ctx.organization.brandColor} />
      <span className="truncate font-heading font-semibold">{ctx.organization.name} support</span>
    </Link>
  );
}
