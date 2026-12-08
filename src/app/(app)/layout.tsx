import { Suspense } from "react";
import { SidebarContent, type NavItem } from "@/components/layout/app-sidebar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { LiveUpdatesProvider } from "@/components/live/live-updates";
import { MobileNavSkeleton, SidebarSkeleton } from "@/components/layout/skeletons";
import { can } from "@/lib/auth/permissions";
import { requireTenantPage } from "@/lib/tenant/context";

/**
 * Staff workspace shell. The frame is static; the sidebar (which needs the
 * session) streams in. Pages run their own tenant checks — a layout is never
 * the only line of defence, because layouts don't re-render on navigation.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <LiveUpdatesProvider>
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-card px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <aside className="hidden border-r border-sidebar-border bg-sidebar lg:block">
        <div className="sticky top-0 h-dvh">
          <Suspense fallback={<SidebarSkeleton />}>
            <Shell variant="sidebar" />
          </Suspense>
        </div>
      </aside>
      <Suspense fallback={<MobileNavSkeleton />}>
        <Shell variant="mobile" />
      </Suspense>
      <main id="main" className="min-w-0 px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
        {children}
      </main>
    </div>
    </LiveUpdatesProvider>
  );
}

async function Shell({ variant }: { variant: "sidebar" | "mobile" }) {
  const ctx = await requireTenantPage({ staffOnly: true });
  const nav: NavItem[] = [
    { href: "/dashboard", label: "Overview", icon: "overview" },
    { href: "/tickets", label: "Tickets", icon: "tickets" },
    { href: "/analytics", label: "Analytics", icon: "analytics" },
    { href: "/knowledge", label: "Knowledge", icon: "knowledge" },
    { href: "/team", label: "Team", icon: "team" },
    ...(can(ctx.role, "org:update") ? [{ href: "/settings", label: "Settings", icon: "settings" } as const] : []),
  ];
  const current = ctx.workspaces.find((w) => w.organizationId === ctx.organizationId)!;
  const props = { nav, current, workspaces: ctx.workspaces, user: ctx.user };

  return variant === "sidebar" ? <SidebarContent {...props} /> : <MobileNav {...props} />;
}
