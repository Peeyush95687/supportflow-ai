import { formatRelative } from "@/lib/format";
import { describeEvent } from "@/lib/tickets/activity";
import type { TicketEventType } from "@/generated/prisma/enums";

type Event = {
  id: string;
  type: TicketEventType;
  fromValue: string | null;
  toValue: string | null;
  createdAt: Date;
  actor: { id: string; name: string } | null;
};

/** Append-only history, newest first. */
export function ActivityFeed({ events, names }: { events: Event[]; names: Record<string, string> }) {
  const ordered = [...events].reverse();
  return (
    <ol className="relative grid gap-4 border-l pl-4" aria-label="Activity">
      {ordered.map((e) => (
        <li key={e.id} className="relative text-sm">
          <span
            aria-hidden
            className={
              e.type === "AI_HANDOFF"
                ? "absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-handoff"
                : "absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-input"
            }
          />
          <p>{describeEvent(e, names)}</p>
          <time dateTime={e.createdAt.toISOString()} className="text-xs text-muted-foreground">
            {formatRelative(e.createdAt)}
          </time>
        </li>
      ))}
    </ol>
  );
}
