import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { ActivityFeed } from "@/components/tickets/activity-feed";
import { Conversation } from "@/components/tickets/conversation";
import { MarkRead } from "@/components/tickets/mark-read";
import { ReplyComposer } from "@/components/tickets/reply-composer";
import { HandoffBadge, StatusBadge } from "@/components/tickets/ticket-badges";
import { TicketProperties } from "@/components/tickets/ticket-properties";
import { Bone, ListSkeleton } from "@/components/layout/skeletons";
import { can } from "@/lib/auth/permissions";
import { formatRelative, formatTicketNumber } from "@/lib/format";
import { requireTenantPage } from "@/lib/tenant/context";
import { ticketId as ticketIdSchema } from "@/lib/validation/ticket";
import { NotFoundError } from "@/lib/errors";
import { notFound } from "next/navigation";
import { getTicketDetail, listAssignableMembers } from "@/services/ticket.service";

export const metadata: Metadata = { title: "Ticket" };

export default function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/tickets"
        className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All tickets
      </Link>
      <Suspense fallback={<TicketSkeleton />}>
        <TicketView params={params} />
      </Suspense>
    </div>
  );
}

async function TicketView({ params }: Pick<PageProps<"/tickets/[id]">, "params">) {
  const ctx = await requireTenantPage({ permission: "ticket:read_all" });
  const parsed = ticketIdSchema.safeParse((await params).id);
  if (!parsed.success) notFound();

  const [ticket, members] = await Promise.all([
    getTicketDetail(ctx, parsed.data).catch((e) => {
      if (e instanceof NotFoundError) notFound();
      throw e;
    }),
    listAssignableMembers(ctx),
  ]);
  const hasUnread = ticket.messages.some((m) => m.authorType === "CUSTOMER" && !m.readAt);
  const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <MarkRead ticketId={ticket.id} hasUnread={hasUnread} />
      <AutoRefresh active={ticket.aiPending} intervalMs={2000} maxMs={100_000} />
      <header className="mt-3">
        <p className="font-mono text-sm text-muted-foreground">{formatTicketNumber(ticket.number)}</p>
        <h1 className="mt-1 text-[clamp(1.6rem,2.6vw,2.2rem)] leading-tight font-semibold">{ticket.subject}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={ticket.status} />
          {ticket.needsHuman && !ticket.agentTakeoverAt && <HandoffBadge />}
          {ticket.archivedAt && (
            <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground">
              Archived
            </span>
          )}
          <span className="text-sm text-muted-foreground">
            Opened {formatRelative(ticket.createdAt)} by {ticket.customer.name}
          </span>
        </div>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section aria-label="Conversation" className="grid content-start gap-6">
          <Conversation
            messages={ticket.messages}
            customerName={ticket.customer.name}
            perspective="staff"
            aiPending={ticket.aiPending}
          />
          {!ticket.archivedAt && (
            <ReplyComposer
              ticketId={ticket.id}
              canAddNotes={can(ctx.role, "ticket:internal_note")}
              closed={ticket.status === "CLOSED"}
              customerName={ticket.customer.name.split(" ")[0]}
            />
          )}
        </section>

        <aside className="grid content-start gap-8 lg:sticky lg:top-6 lg:self-start" aria-label="Ticket details">
          <TicketProperties
            ticket={{
              id: ticket.id,
              status: ticket.status,
              priority: ticket.priority,
              assigneeId: ticket.assignee?.id ?? null,
              needsHuman: ticket.needsHuman,
              agentTakeoverAt: ticket.agentTakeoverAt,
              archived: Boolean(ticket.archivedAt),
            }}
            members={members}
            canArchive={can(ctx.role, "ticket:archive")}
          />

          <section aria-labelledby="customer-heading" className="rounded-xl border bg-card p-4">
            <h2 id="customer-heading" className="text-sm font-semibold">Customer</h2>
            <p className="mt-2 font-medium">{ticket.customer.name}</p>
            <p className="text-sm break-all text-muted-foreground">{ticket.customer.email}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Channel</dt>
              <dd>{ticket.channel === "WIDGET" ? "Chat" : "Created by staff"}</dd>
              <dt className="text-muted-foreground">Opened</dt>
              <dd>{timeFormat.format(ticket.createdAt)}</dd>
              <dt className="text-muted-foreground">First reply</dt>
              <dd>{ticket.firstResponseAt ? timeFormat.format(ticket.firstResponseAt) : "Not yet"}</dd>
            </dl>
          </section>

          <section aria-labelledby="activity-heading">
            <h2 id="activity-heading" className="mb-3 text-sm font-semibold">Activity</h2>
            <ActivityFeed events={ticket.events} names={ticket.userNames} />
          </section>
        </aside>
      </div>
    </>
  );
}

function TicketSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket">
      <Bone className="mt-4 h-4 w-16" />
      <Bone className="mt-2 h-9 w-2/3" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <ListSkeleton rows={3} />
        <div className="grid content-start gap-3">
          <Bone className="h-10" />
          <Bone className="h-10" />
          <Bone className="h-10" />
        </div>
      </div>
    </div>
  );
}
