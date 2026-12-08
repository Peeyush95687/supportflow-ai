import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { TicketList } from "@/components/tickets/ticket-list";
import { Button } from "@/components/ui/button";
import { requireTenantPage } from "@/lib/tenant/context";
import { listTicketsQuerySchema } from "@/lib/validation/ticket";
import { listTickets } from "@/services/ticket.service";

export const metadata: Metadata = { title: "Your conversations" };

export default function SupportHomePage() {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold">Your conversations</h1>
        <Button asChild size="lg" className="h-10">
          <Link href="/support/new">
            <Plus aria-hidden />
            New conversation
          </Link>
        </Button>
      </div>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Conversations />
      </Suspense>
    </>
  );
}

async function Conversations() {
  const ctx = await requireTenantPage({ permission: "ticket:read_own" });
  // listTickets scopes customers to their own tickets.
  const { tickets } = await listTickets(ctx, listTicketsQuerySchema.parse({}));

  if (tickets.length === 0) {
    return (
      <div className="mt-8 rounded-xl border border-dashed px-6 py-12 text-center">
        <p className="font-medium">No conversations yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask {ctx.organization.name} a question and the answer shows up here.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-8">
      <TicketList tickets={tickets} hrefBase="/support" staff={false} />
    </div>
  );
}
