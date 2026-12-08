"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bell, Hand, MessageSquare, UserCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiFetch } from "@/lib/api/client";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useLiveUpdates } from "./live-updates";

type Item = {
  id: string;
  type: "TICKET_ASSIGNED" | "TICKET_REPLY" | "HANDOFF_REQUESTED" | "INVITATION_ACCEPTED";
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

const ICONS = {
  TICKET_ASSIGNED: UserCheck,
  TICKET_REPLY: MessageSquare,
  HANDOFF_REQUESTED: Hand,
  INVITATION_ACCEPTED: UserPlus,
} as const;

export function NotificationBell({ align = "start" }: { align?: "start" | "end" }) {
  const router = useRouter();
  const { unread, setUnread } = useLiveUpdates();
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    const result = await apiFetch<{ unread: number; items: Item[] }>("/api/notifications", { cache: "no-store" });
    if (!result.ok) return setFailed(true);
    setFailed(false);
    setItems(result.data.items);
    setUnread(result.data.unread);
  }

  async function markRead(body: { ids: string[] } | { all: true }) {
    const result = await apiFetch<{ unread: number }>("/api/notifications/read", { method: "POST", json: body });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    setUnread(result.data.unread);
    const now = new Date().toISOString();
    setItems((list) =>
      list?.map((n) => ("all" in body || body.ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)) ?? null,
    );
  }

  function open(item: Item) {
    if (!item.readAt) void markRead({ ids: [item.id] });
    if (item.link) router.push(item.link);
  }

  const label = unread ? `Notifications, ${unread} unread` : "Notifications";

  return (
    <DropdownMenu onOpenChange={(isOpen) => isOpen && void load()}>
      <DropdownMenuTrigger
        aria-label={label}
        className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-md text-sidebar-foreground/80 outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Bell className="size-[1.125rem]" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-handoff px-1 text-[0.625rem] leading-none font-semibold text-white tabular-nums"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} sideOffset={6} className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => void markRead({ all: true })}
              className="-my-2 h-9 rounded-md px-2 text-sm font-medium text-primary outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Mark all read
            </button>
          )}
        </div>

        {items === null && !failed && <p className="px-4 py-6 text-sm text-muted-foreground">Loading…</p>}
        {failed && (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Couldn&apos;t load notifications.{" "}
            <button type="button" onClick={() => void load()} className="font-medium text-primary underline-offset-4 hover:underline">
              Try again
            </button>
          </p>
        )}
        {items?.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="mt-1 text-sm text-muted-foreground">Assignments, replies and handoffs show up here.</p>
          </div>
        )}
        {items && items.length > 0 && (
          <div className="max-h-[min(24rem,60dvh)] overflow-y-auto py-1">
            {items.map((n) => {
              const Icon = ICONS[n.type];
              return (
                <DropdownMenuItem
                  key={n.id}
                  onSelect={() => open(n)}
                  className="mx-1 grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 rounded-md px-3 py-2.5"
                >
                  <Icon
                    aria-hidden
                    className={cn("mt-0.5 size-4", n.type === "HANDOFF_REQUESTED" ? "text-handoff-ink" : "text-muted-foreground")}
                  />
                  <span className="min-w-0">
                    <span className={cn("block text-sm leading-5", !n.readAt && "font-semibold")}>
                      {!n.readAt && <span className="sr-only">Unread: </span>}
                      {n.title}
                    </span>
                    {n.body && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{n.body}</span>}
                    <time dateTime={n.createdAt} className="mt-0.5 block text-xs text-muted-foreground">
                      {formatRelative(new Date(n.createdAt))}
                    </time>
                  </span>
                </DropdownMenuItem>
              );
            })}
          </div>
        )}
        {items && items.length > 0 && (
          <div className="border-t px-4 py-2.5">
            <Link href="/tickets?needsHuman=true" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              See conversations waiting for a person
            </Link>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
