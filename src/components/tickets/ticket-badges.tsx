import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

const STATUS: Record<TicketStatus, { label: string; className: string }> = {
  OPEN: { label: "Open", className: "bg-accent text-accent-foreground" },
  IN_PROGRESS: { label: "In progress", className: "bg-[#E4ECF6] text-[#24507A]" },
  WAITING: { label: "Waiting on customer", className: "bg-muted text-muted-foreground" },
  RESOLVED: { label: "Resolved", className: "bg-muted text-muted-foreground" },
  CLOSED: { label: "Closed", className: "bg-muted text-muted-foreground" },
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", s.className)}>
      {s.label}
    </span>
  );
}

/** Priority is a colored rail on the row's left edge plus a text label for screen readers. */
export const PRIORITY: Record<TicketPriority, { label: string; rail: string }> = {
  LOW: { label: "Low priority", rail: "bg-border" },
  MEDIUM: { label: "Medium priority", rail: "bg-[#8FA3AA]" },
  HIGH: { label: "High priority", rail: "bg-foreground" },
  URGENT: { label: "Urgent", rail: "bg-destructive" },
};

export function HandoffBadge() {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-handoff-soft px-2.5 text-xs font-medium whitespace-nowrap text-handoff-ink">
      <span aria-hidden className="size-1.5 rounded-full bg-handoff" />
      Needs a person
    </span>
  );
}
