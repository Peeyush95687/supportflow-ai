"use client";

import { useTransition } from "react";
import { Archive, ArchiveRestore, Hand } from "lucide-react";
import { toast } from "sonner";
import { archiveTicketAction, assignTicketAction, takeOverAction, updateTicketAction } from "@/actions/tickets";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import type { FormState } from "@/lib/form-state";
import { STATUS_LABELS } from "@/lib/tickets/workflow";

const PRIORITIES: { value: TicketPriority; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent" },
];
const UNASSIGNED = "__unassigned";

function report(result: FormState) {
  if (!result.message) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function TicketProperties({
  ticket,
  members,
  canArchive,
}: {
  ticket: {
    id: string;
    status: TicketStatus;
    priority: TicketPriority;
    assigneeId: string | null;
    needsHuman: boolean;
    agentTakeoverAt: Date | null;
    archived: boolean;
  };
  members: { id: string; name: string }[];
  canArchive: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<FormState>) => startTransition(async () => report(await fn()));
  const disabled = pending || ticket.archived;

  return (
    <div className="grid gap-4" aria-busy={pending}>
      {ticket.needsHuman && !ticket.agentTakeoverAt && !ticket.archived && (
        <div className="rounded-lg bg-handoff-soft p-3 text-sm text-handoff-ink">
          <p className="font-medium">The AI handed this to your team</p>
          <p className="mt-1">Take it over so the AI stops replying, or just reply to the customer.</p>
          <Button size="sm" className="mt-3 h-9" disabled={pending} onClick={() => run(() => takeOverAction(ticket.id))}>
            <Hand aria-hidden />
            Take over
          </Button>
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="ticket-status">Status</Label>
        <Select
          value={ticket.status}
          disabled={disabled}
          onValueChange={(status) => run(() => updateTicketAction(ticket.id, { status }))}
        >
          <SelectTrigger id="ticket-status" className="h-10! w-full bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="ticket-priority">Priority</Label>
        <Select
          value={ticket.priority}
          disabled={disabled}
          onValueChange={(priority) => run(() => updateTicketAction(ticket.id, { priority }))}
        >
          <SelectTrigger id="ticket-priority" className="h-10! w-full bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRIORITIES.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="ticket-assignee">Assignee</Label>
        <Select
          value={ticket.assigneeId ?? UNASSIGNED}
          disabled={disabled}
          onValueChange={(v) => run(() => assignTicketAction(ticket.id, v === UNASSIGNED ? null : v))}
        >
          <SelectTrigger id="ticket-assignee" className="h-10! w-full bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
            {members.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {canArchive && (
        <Button
          variant="ghost"
          className="h-10 justify-start text-muted-foreground"
          disabled={pending}
          onClick={() => run(() => archiveTicketAction(ticket.id, !ticket.archived))}
        >
          {ticket.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
          {ticket.archived ? "Restore ticket" : "Archive ticket"}
        </Button>
      )}
    </div>
  );
}
