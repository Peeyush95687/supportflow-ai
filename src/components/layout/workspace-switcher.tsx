"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { switchWorkspaceAction } from "@/actions/workspace";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { WorkspaceSummary } from "@/lib/tenant/context";

export function WorkspaceSwatch({ name, color }: { name: string; color: string | null }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-md font-heading text-sm font-semibold text-white!"
      style={{ background: color ?? "var(--ink-panel)" }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
}) {
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-sidebar-accent disabled:opacity-60"
        disabled={pending}
        aria-label={`Current workspace: ${current.name}. Switch workspace`}
      >
        <WorkspaceSwatch name={current.name} color={current.brandColor} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{current.name}</span>
          <span className="block text-xs text-muted-foreground">{ROLE_LABELS[current.role]}</span>
        </span>
        <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground">Your workspaces</DropdownMenuLabel>
        {workspaces.map((w) => {
          const isCurrent = w.organizationId === current.organizationId;
          return (
            <DropdownMenuItem
              key={w.organizationId}
              disabled={isCurrent}
              onSelect={() => startTransition(() => switchWorkspaceAction(w.organizationId))}
              className="gap-3"
            >
              <WorkspaceSwatch name={w.name} color={w.brandColor} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{w.name}</span>
                <span className="block text-xs text-muted-foreground">{ROLE_LABELS[w.role]}</span>
              </span>
              {isCurrent && <Check className="size-4" aria-label="Current" />}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding" className="gap-3">
            <Plus className="size-4" aria-hidden />
            New workspace
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
