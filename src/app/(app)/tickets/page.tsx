import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { NewTicketDialog } from "@/components/tickets/new-ticket-dialog";
import { Pagination, TicketList } from "@/components/tickets/ticket-list";
import { TicketToolbar } from "@/components/tickets/ticket-toolbar";
import { requireTenantPage } from "@/lib/tenant/context";
import { cn } from "@/lib/utils";
import { listTicketsQuerySchema } from "@/lib/validation/ticket";
import { listCustomers, listTickets } from "@/services/ticket.service";

export const metadata: Metadata = { title: "Tickets" };

const ACTIVE = "OPEN,IN_PROGRESS,WAITING";
const VIEWS = {
  active: { label: "Active", query: { status: ACTIVE } },
  mine: { label: "Assigned to me", query: { status: ACTIVE, assignee: "me" } },
  unassigned: { label: "Unassigned", query: { status: ACTIVE, assignee: "unassigned" } },
  handoff: { label: "Needs a person", query: { needsHuman: "true" } },
  done: { label: "Resolved and closed", query: { status: "RESOLVED,CLOSED" } },
  archived: { label: "Archived", query: { archived: "true" } },
} as const;
type View = keyof typeof VIEWS;

type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function hrefWith(sp: SearchParams, changes: Record<string, string | null>) {
  const next = new URLSearchParams();
  for (const key of ["view", "priority", "q", "page"]) {
    const v = first(sp[key]);
    if (v) next.set(key, v);
  }
  for (const [k, v] of Object.entries(changes)) {
    if (v) next.set(k, v);
    else next.delete(k);
  }
  const s = next.toString();
  return s ? `/tickets?${s}` : "/tickets";
}

export default function TicketsPage({ searchParams }: PageProps<"/tickets">) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<TicketsSkeleton />}>
        <Tickets searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Tickets({ searchParams }: Pick<PageProps<"/tickets">, "searchParams">) {
  const ctx = await requireTenantPage({ permission: "ticket:read_all" });
  const sp = await searchParams;
  const viewParam = first(sp.view);
  const view: View = viewParam && viewParam in VIEWS ? (viewParam as View) : "active";

  const query = listTicketsQuerySchema.parse({
    ...VIEWS[view].query,
    priority: first(sp.priority),
    q: first(sp.q),
    page: first(sp.page),
  });
  const [result, customers] = await Promise.all([listTickets(ctx, query), listCustomers(ctx)]);
  const filtered = Boolean(query.q || query.priority);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Tickets</h1>
          <p className="mt-2 text-muted-foreground">Every customer conversation in {ctx.organization.name}.</p>
        </div>
        <NewTicketDialog customers={customers} />
      </header>

      <nav aria-label="Ticket views" className="mt-8 -mx-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul className="flex min-w-max gap-1 px-1">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <li key={v}>
              <Link
                href={hrefWith(sp, { view: v === "active" ? null : v, page: null })}
                aria-current={v === view ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center rounded-md px-3 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                  v === view && "bg-card font-medium text-foreground shadow-[0_1px_2px_rgb(21_33_43/0.08)]",
                )}
              >
                {VIEWS[v].label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-4">
        <TicketToolbar />
      </div>

      <section className="mt-4" aria-label={`${VIEWS[view].label} tickets`} aria-live="polite">
        {result.tickets.length === 0 ? (
          <div className="rounded-xl border border-dashed px-6 py-14 text-center">
            <p className="font-medium">{filtered ? "No tickets match these filters" : "Nothing here"}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {filtered
                ? "Try a different search or priority."
                : view === "handoff"
                  ? "The AI hasn't handed anything to your team."
                  : view === "mine"
                    ? "No active tickets are assigned to you."
                    : "When customers write in, their conversations appear here."}
            </p>
          </div>
        ) : (
          <>
            <TicketList tickets={result.tickets} hrefBase="/tickets" />
            <Pagination
              page={result.page}
              pageCount={result.pageCount}
              total={result.total}
              hrefFor={(p) => hrefWith(sp, { page: p === 1 ? null : String(p) })}
            />
          </>
        )}
      </section>
    </>
  );
}

function TicketsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading tickets">
      <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Tickets</h1>
      <div className="mt-20">
        <ListSkeleton rows={6} />
      </div>
    </div>
  );
}
