import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/skeletons";
import { UserPlus } from "lucide-react";
import { HandoffBadge, PRIORITY, StatusBadge } from "@/components/tickets/ticket-badges";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { formatRelative, formatTicketNumber } from "@/lib/format";
import { requireTenantPage } from "@/lib/tenant/context";
import { cn } from "@/lib/utils";
import { getWorkspaceOverview } from "@/services/analytics.service";

export const metadata: Metadata = { title: "Overview" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const ctx = await requireTenantPage({ permission: "analytics:read" });
  const { counts, recent } = await getWorkspaceOverview(ctx);
  const firstName = ctx.user.name.split(" ")[0];

  const figures = [
    { label: "Open conversations", value: counts.open },
    { label: "Waiting for a person", value: counts.needsHuman, signal: counts.needsHuman > 0 },
    { label: "Unassigned", value: counts.unassigned },
    { label: "Assigned to you", value: counts.mine },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{ctx.organization.name}</p>
          <h1 className="mt-1 text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">
            Hello, {firstName}
          </h1>
        </div>
        {can(ctx.role, "member:invite") && counts.members < 2 && (
          <Button asChild variant="outline" size="lg">
            <Link href="/team">
              <UserPlus aria-hidden />
              Invite your team
            </Link>
          </Button>
        )}
      </header>

      {/* One strip of figures with dividers, not a row of cards. */}
      <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-xl border bg-card md:grid-cols-4">
        {figures.map((f, i) => (
          <div
            key={f.label}
            className={cn(
              "px-5 py-5",
              i % 2 === 1 && "border-l",
              i >= 2 && "border-t md:border-t-0",
              i === 2 && "md:border-l",
            )}
          >
            <dt className="text-sm text-muted-foreground">{f.label}</dt>
            <dd
              className={cn(
                "mt-2 font-heading text-4xl font-semibold tabular-nums tracking-tight",
                f.signal && "text-handoff-ink",
              )}
            >
              {f.value}
            </dd>
          </div>
        ))}
      </dl>

      <section className="mt-12" aria-labelledby="recent-heading">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="recent-heading" className="text-xl font-semibold">Latest activity</h2>
          <Link href="/tickets" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            All tickets
          </Link>
        </div>

        {recent.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed px-6 py-12 text-center">
            <p className="font-medium">No conversations yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              When a customer writes in, the conversation shows up here.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y overflow-hidden rounded-xl border bg-card">
            {recent.map((t) => (
              <li key={t.id} className="relative grid gap-x-4 gap-y-1 py-4 pr-5 pl-6 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50 sm:grid-cols-[5rem_minmax(0,1fr)_auto]">
                <span aria-hidden className={cn("absolute inset-y-3 left-0 w-1 rounded-r-full", PRIORITY[t.priority].rail)} />
                <span className="font-mono text-sm leading-6 text-muted-foreground">{formatTicketNumber(t.number)}</span>
                <div className="min-w-0">
                  <p className="truncate leading-6 font-medium">
                    <Link href={`/tickets/${t.id}`} className="outline-none after:absolute after:inset-0 focus-visible:underline">
                      {t.subject}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    <span className="sr-only">{PRIORITY[t.priority].label}. </span>
                    {t.customer.name}
                    {t.assignee ? `, assigned to ${t.assignee.name}` : ", unassigned"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {t.needsHuman && t.status !== "RESOLVED" && t.status !== "CLOSED" && <HandoffBadge />}
                  <StatusBadge status={t.status} />
                  <time dateTime={t.lastMessageAt.toISOString()} className="text-sm text-muted-foreground tabular-nums">
                    {formatRelative(t.lastMessageAt)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
