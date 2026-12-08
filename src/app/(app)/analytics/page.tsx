import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BookPlus } from "lucide-react";
import { VolumeChart } from "@/components/analytics/volume-chart";
import { PageSkeleton } from "@/components/layout/skeletons";
import { can } from "@/lib/auth/permissions";
import { formatDuration, formatRelative, formatTicketNumber } from "@/lib/format";
import { requireTenantPage } from "@/lib/tenant/context";
import { HANDOFF_REASON_LABELS } from "@/lib/tickets/activity";
import { cn } from "@/lib/utils";
import { ANALYTICS_RANGES, parseRange } from "@/lib/analytics/range";
import { getAnalytics, type Analytics } from "@/services/analytics.service";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

async function Report({ searchParams }: Pick<PageProps<"/analytics">, "searchParams">) {
  const ctx = await requireTenantPage({ permission: "analytics:read" });
  const days = parseRange((await searchParams).days);
  const data = await getAnalytics(ctx, days);
  const { totals, ratings } = data;
  const rated = ratings.helpful + ratings.notHelpful;

  const figures = [
    { label: "Conversations started", value: String(totals.created), note: `${totals.resolved} resolved so far` },
    {
      label: "Median first reply",
      value: totals.medianFirstReplySeconds === null ? "None yet" : formatDuration(totals.medianFirstReplySeconds),
      note: "From the assistant or a person",
    },
    {
      label: "Median wait for a person",
      value: totals.medianPersonReplySeconds === null ? "None yet" : formatDuration(totals.medianPersonReplySeconds),
      note: `Across ${totals.personReplied} conversation${totals.personReplied === 1 ? "" : "s"} a person answered`,
    },
    {
      label: "Answers rated helpful",
      value: rated ? percent(ratings.helpful / rated) : "No ratings",
      note: rated ? `${ratings.helpful} of ${rated} customer ratings` : "Customers rate each assistant answer",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{ctx.organization.name}</p>
          <h1 className="mt-1 text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Analytics</h1>
        </div>
        <RangePicker days={days} />
      </header>

      <section aria-labelledby="share-heading" className="mt-8 grid gap-6 rounded-xl border bg-card p-6 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
        <div>
          <h2 id="share-heading" className="text-sm text-muted-foreground">
            Handled by the assistant alone, last {days} days
          </h2>
          <p className="mt-2 font-sans text-[clamp(3.25rem,7vw,4.75rem)] leading-none font-semibold tracking-tight">
            {totals.assistantRate === null ? "–" : percent(totals.assistantRate)}
          </p>
          <p className="mt-4 max-w-sm text-sm text-muted-foreground">
            {totals.created === 0
              ? "No conversations in this period yet."
              : `${totals.assistant} of ${totals.created} conversations were answered from your knowledge base without anyone on the team stepping in.`}
          </p>
          <ShareBar assistant={totals.assistant} team={totals.team} />
        </div>
        <VolumeChart
          points={data.daily.map((d) => ({ day: d.day.toISOString(), assistant: d.assistant, team: d.team }))}
        />
      </section>

      <dl className="mt-6 grid grid-cols-1 overflow-hidden rounded-xl border bg-card sm:grid-cols-2 lg:grid-cols-4">
        {figures.map((f, i) => (
          <div
            key={f.label}
            className={cn(
              "px-5 py-5",
              i > 0 && "border-t sm:border-t-0",
              i % 2 === 1 && "sm:border-l",
              i >= 2 && "sm:border-t lg:border-t-0",
              i === 2 && "lg:border-l",
            )}
          >
            <dt className="text-sm text-muted-foreground">{f.label}</dt>
            <dd className="mt-2 text-3xl font-semibold tracking-tight">{f.value}</dd>
            <dd className="mt-1 text-sm text-muted-foreground">{f.note}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <HandoffReasons reasons={data.handoffReasons} />
        <KnowledgeGaps gaps={data.gaps} canManage={can(ctx.role, "knowledge:manage")} />
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Days run midnight to midnight UTC. Archived conversations are left out.
      </p>
    </div>
  );
}

function RangePicker({ days }: { days: number }) {
  return (
    <nav aria-label="Time range" className="flex rounded-lg border bg-card p-1">
      {ANALYTICS_RANGES.map((d) => (
        <Link
          key={d}
          href={`/analytics?days=${d}`}
          aria-current={d === days ? "page" : undefined}
          scroll={false}
          className={cn(
            "inline-flex h-10 items-center rounded-md px-3.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            d === days && "bg-accent font-medium text-accent-foreground",
          )}
        >
          Last {d} days
        </Link>
      ))}
    </nav>
  );
}

/** Thin segmented bar: one whole split in two, no text inside, names in the legend above. */
function ShareBar({ assistant, team }: { assistant: number; team: number }) {
  if (assistant + team === 0) return null;
  return (
    <div
      role="img"
      aria-label={`${assistant} assistant only, ${team} team stepped in`}
      className="mt-6 flex h-2 max-w-sm gap-[2px]"
    >
      {assistant > 0 && <span className="rounded-full bg-series-assistant" style={{ flex: `${assistant} 1 0` }} />}
      {team > 0 && <span className="rounded-full bg-series-team" style={{ flex: `${team} 1 0` }} />}
    </div>
  );
}

function HandoffReasons({ reasons }: { reasons: Analytics["handoffReasons"] }) {
  const max = Math.max(1, ...reasons.map((r) => r.count));
  return (
    <section aria-labelledby="reasons-heading" className="rounded-xl border bg-card p-6">
      <h2 id="reasons-heading" className="text-base font-semibold">Why conversations reached a person</h2>
      <p className="mt-1 text-sm text-muted-foreground">Each time the assistant handed a conversation to your team.</p>
      {reasons.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">No handoffs in this period.</p>
      ) : (
        <ul className="mt-5 grid gap-4">
          {reasons.map((r) => (
            <li key={r.reason}>
              <div className="flex items-baseline justify-between gap-4 text-sm">
                <span>{HANDOFF_REASON_LABELS[r.reason] ?? r.reason}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <span
                  aria-hidden
                  className="h-3 rounded-r-[4px] bg-series-team"
                  style={{ width: `calc((100% - 3rem) * ${r.count / max})`, minWidth: "2px" }}
                />
                <span className="text-sm font-semibold tabular-nums">{r.count}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function KnowledgeGaps({ gaps, canManage }: { gaps: Analytics["gaps"]; canManage: boolean }) {
  return (
    <section aria-labelledby="gaps-heading" className="rounded-xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="gaps-heading" className="text-base font-semibold">Questions your docs didn&apos;t answer</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            An article on each of these lets the assistant answer it next time.
          </p>
        </div>
        {canManage && gaps.length > 0 && (
          <Link
            href="/knowledge"
            className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <BookPlus className="size-4" aria-hidden />
            Write an article
          </Link>
        )}
      </div>
      {gaps.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          Nothing in this period. Every question had a matching article.
        </p>
      ) : (
        <ul className="mt-4 divide-y">
          {gaps.map((g) => (
            <li key={g.ticket.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-3 has-[a:focus-visible]:bg-muted/50">
              <div className="min-w-0">
                <p className="truncate leading-6 font-medium">
                  <Link href={`/tickets/${g.ticket.id}`} className="outline-none after:absolute after:inset-0 hover:underline focus-visible:underline">
                    {g.subject}
                  </Link>
                </p>
                <p className="text-sm text-muted-foreground">
                  Latest <span className="font-mono">{formatTicketNumber(g.ticket.number)}</span>,{" "}
                  <time dateTime={g.at.toISOString()}>{formatRelative(g.at)}</time>.{" "}
                  {HANDOFF_REASON_LABELS[g.reason]}
                </p>
              </div>
              <p className="text-right text-sm leading-6 whitespace-nowrap text-muted-foreground">
                <span className="font-semibold text-foreground tabular-nums">{g.count}</span> {g.count === 1 ? "time" : "times"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
