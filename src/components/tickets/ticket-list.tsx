import Link from "next/link";
import { Lock } from "lucide-react";
import { HandoffBadge, PRIORITY, StatusBadge } from "@/components/tickets/ticket-badges";
import { formatRelative, formatTicketNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TicketListResult } from "@/services/ticket.service";

type Row = TicketListResult["tickets"][number];

/**
 * One row per ticket: priority rail (staff only), number, subject with last-message preview,
 * people, status. The subject link stretches over the row, so the whole row is
 * clickable but there is still exactly one link per ticket for keyboard users.
 * `staff` adds triage details (priority, customer, assignee) customers don't see.
 */
export function TicketList({ tickets, hrefBase, staff = true }: { tickets: Row[]; hrefBase: string; staff?: boolean }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {tickets.map((t) => {
        const unread = t.unread > 0;
        const preview = t.lastMessage;
        return (
          <li
            key={t.id}
            className="relative grid gap-x-4 gap-y-1 py-4 pr-5 pl-6 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50 sm:grid-cols-[5rem_minmax(0,1fr)_auto]"
          >
            {staff && (
              <span aria-hidden className={cn("absolute inset-y-3 left-0 w-1 rounded-r-full", PRIORITY[t.priority].rail)} />
            )}
            <span className="font-mono text-sm leading-6 text-muted-foreground">{formatTicketNumber(t.number)}</span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 leading-6">
                {unread && (
                  <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
                )}
                <Link
                  href={`${hrefBase}/${t.id}`}
                  className={cn(
                    "truncate outline-none after:absolute after:inset-0 focus-visible:underline",
                    unread ? "font-semibold" : "font-medium",
                  )}
                >
                  {t.subject}
                  <span className="sr-only">
                    {staff ? `, ${PRIORITY[t.priority].label}` : ""}
                    {unread ? `, ${t.unread} unread` : ""}
                  </span>
                </Link>
              </p>
              {preview && (
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                  {preview.isInternal && <Lock className="size-3 shrink-0" aria-label="Internal note:" />}
                  <span className="truncate">{preview.body}</span>
                </p>
              )}
              {staff && (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {t.customer.name}
                  {t.assignee ? `, assigned to ${t.assignee.name}` : ", unassigned"}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {t.needsHuman && (t.status === "OPEN" || t.status === "IN_PROGRESS" || t.status === "WAITING") && <HandoffBadge />}
              <StatusBadge status={t.status} />
              <time dateTime={t.lastMessageAt.toISOString()} className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
                {formatRelative(t.lastMessageAt)}
              </time>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Pagination({
  page,
  pageCount,
  total,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  if (pageCount <= 1) return null;
  const link = "inline-flex h-10 items-center rounded-md border bg-card px-4 text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-4">
      <p className="text-sm text-muted-foreground">
        Page {page} of {pageCount}, {total} tickets
      </p>
      <div className="flex gap-2">
        {page > 1 && (
          <Link href={hrefFor(page - 1)} className={link} rel="prev">
            Previous
          </Link>
        )}
        {page < pageCount && (
          <Link href={hrefFor(page + 1)} className={link} rel="next">
            Next
          </Link>
        )}
      </div>
    </nav>
  );
}
