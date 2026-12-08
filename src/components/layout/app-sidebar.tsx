"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, BookOpen, Inbox, LayoutDashboard, LogOut, Settings, Users } from "lucide-react";
import { signOutAction } from "@/actions/workspace";
import { LogoMark } from "@/components/brand/logo";
import { NotificationBell } from "@/components/live/notification-bell";
import { WorkspaceSwitcher } from "./workspace-switcher";
import type { WorkspaceSummary } from "@/lib/tenant/context";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; icon: "overview" | "tickets" | "analytics" | "knowledge" | "team" | "settings" };

const ICONS = { overview: LayoutDashboard, tickets: Inbox, analytics: BarChart3, knowledge: BookOpen, team: Users, settings: Settings } as const;

export type SidebarProps = {
  nav: NavItem[];
  current: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
  user: { name: string; email: string };
  onNavigate?: () => void;
  /** The mobile header carries its own bell, so the sheet hides this one. */
  showBell?: boolean;
};

export function SidebarContent({ nav, current, workspaces, user, onNavigate, showBell = true }: SidebarProps) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <div className="flex min-h-11 items-center gap-2 pl-2">
        <LogoMark className="size-6" />
        <span className="flex-1 font-heading font-semibold tracking-tight">SupportFlow</span>
        {showBell && <NotificationBell />}
      </div>

      <WorkspaceSwitcher current={current} workspaces={workspaces} />

      <nav aria-label="Main" className="flex-1">
        <ul className="grid gap-0.5">
          {nav.map((item) => {
            const Icon = ICONS[item.icon];
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-10 items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground/80 outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                    active && "bg-card font-medium text-sidebar-foreground shadow-[0_1px_2px_rgb(21_33_43/0.06)]",
                  )}
                >
                  {active && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" />}
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border pt-4">
        <div className="px-2">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <form action={signOutAction} className="mt-2">
          <button
            type="submit"
            className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground/80 outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
