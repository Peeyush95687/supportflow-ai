import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { Conversation } from "@/components/tickets/conversation";
import { MarkRead } from "@/components/tickets/mark-read";
import { ReplyComposer } from "@/components/tickets/reply-composer";
import { StatusBadge } from "@/components/tickets/ticket-badges";
import { NotFoundError } from "@/lib/errors";
import { formatTicketNumber } from "@/lib/format";
import { requireTenantPage } from "@/lib/tenant/context";
import { ticketId as ticketIdSchema } from "@/lib/validation/ticket";
import { getTicketDetail } from "@/services/ticket.service";

export const metadata: Metadata = { title: "Conversation" };

export default function CustomerConversationPage({ params }: PageProps<"/support/[id]">) {
  return (
    <>
      <Link
        href="/support"
        className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Your conversations
      </Link>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <CustomerConversation params={params} />
      </Suspense>
    </>
  );
}

async function CustomerConversation({ params }: Pick<PageProps<"/support/[id]">, "params">) {
  const ctx = await requireTenantPage({ permission: "ticket:read_own" });
  const parsed = ticketIdSchema.safeParse((await params).id);
  if (!parsed.success) notFound();

  // Scoped to this customer's own tickets; internal notes are never loaded.
  const ticket = await getTicketDetail(ctx, parsed.data).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const hasUnread = ticket.messages.some((m) => m.authorType !== "CUSTOMER" && !m.readAt);
  // The customer can rate the assistant's latest answer while the AI is still handling the ticket.
  const lastAi = ticket.messages.findLast((m) => m.authorType === "AI");
  const rateableMessageId =
    lastAi && Array.isArray(lastAi.sources) && lastAi.sources.length > 0 && lastAi.aiFeedback.length === 0 &&
    !ticket.needsHuman && ticket.status !== "RESOLVED" && ticket.status !== "CLOSED"
      ? lastAi.id
      : null;

  return (
    <>
      <MarkRead ticketId={ticket.id} hasUnread={hasUnread} />
      <AutoRefresh active={ticket.aiPending} intervalMs={2000} maxMs={100_000} />
      <header className="mt-3 mb-8">
        <p className="font-mono text-sm text-muted-foreground">{formatTicketNumber(ticket.number)}</p>
        <h1 className="mt-1 text-2xl leading-tight font-semibold sm:text-3xl">{ticket.subject}</h1>
        <div className="mt-3">
          <StatusBadge status={ticket.status} />
        </div>
      </header>
      <div className="grid gap-6">
        <Conversation
          messages={ticket.messages}
          customerName={ticket.customer.name}
          perspective="customer"
          ticketId={ticket.id}
          rateableMessageId={rateableMessageId}
          aiPending={ticket.aiPending}
        />
        <ReplyComposer ticketId={ticket.id} canAddNotes={false} closed={ticket.status === "CLOSED"} />
      </div>
    </>
  );
}
