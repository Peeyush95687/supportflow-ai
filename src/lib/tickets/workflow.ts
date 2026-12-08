import type { TicketStatus } from "@/generated/prisma/enums";

/**
 * Ticket status rules, kept pure so they're unit-tested on their own and the
 * service just applies them inside its transaction.
 */

export const ACTIVE_STATUSES: readonly TicketStatus[] = ["OPEN", "IN_PROGRESS", "WAITING"];
export const isActive = (status: TicketStatus) => ACTIVE_STATUSES.includes(status);

export type ReplyOutcome =
  | { allowed: true; nextStatus: TicketStatus }
  | { allowed: false; reason: string };

/** A customer writing back reopens a ticket that was waiting on them or resolved. */
export function afterCustomerReply(status: TicketStatus): ReplyOutcome {
  if (status === "CLOSED") {
    return { allowed: false, reason: "This conversation is closed. Start a new one and we'll pick it up." };
  }
  return { allowed: true, nextStatus: status === "WAITING" || status === "RESOLVED" ? "OPEN" : status };
}

/** The first public staff reply picks the ticket up. Closed tickets must be reopened first. */
export function afterStaffReply(status: TicketStatus): ReplyOutcome {
  if (status === "CLOSED") {
    return { allowed: false, reason: "This ticket is closed. Reopen it before replying to the customer." };
  }
  return { allowed: true, nextStatus: status === "OPEN" ? "IN_PROGRESS" : status };
}

/** resolvedAt/closedAt follow the status: set on entry, cleared when a ticket is reopened. */
export function lifecycleTimestamps(
  status: TicketStatus,
  current: { resolvedAt: Date | null; closedAt: Date | null },
  now: Date = new Date(),
): { resolvedAt: Date | null; closedAt: Date | null } {
  switch (status) {
    case "RESOLVED":
      return { resolvedAt: current.resolvedAt ?? now, closedAt: null };
    case "CLOSED":
      return { resolvedAt: current.resolvedAt ?? now, closedAt: current.closedAt ?? now };
    default:
      return { resolvedAt: null, closedAt: null };
  }
}

export const STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING: "Waiting on customer",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};
