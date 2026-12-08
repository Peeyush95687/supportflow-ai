import "server-only";
import { prisma } from "@/lib/db/prisma";
import { can } from "@/lib/auth/permissions";
import { ForbiddenError } from "@/lib/errors";
import type { AnalyticsRange } from "@/lib/analytics/range";
import type { TenantContext } from "@/lib/tenant/context";

const ACTIVE_STATUSES = ["OPEN", "IN_PROGRESS", "WAITING"] as const;

/** Headline numbers and recent activity for the overview page. */
export async function getWorkspaceOverview(ctx: TenantContext) {
  if (!can(ctx.role, "analytics:read")) throw new ForbiddenError();
  const organizationId = ctx.organizationId;
  const live = { organizationId, archivedAt: null, status: { in: [...ACTIVE_STATUSES] } };

  const [open, needsHuman, unassigned, mine, members, documents, recent] = await Promise.all([
    prisma.ticket.count({ where: live }),
    prisma.ticket.count({ where: { ...live, needsHuman: true } }),
    prisma.ticket.count({ where: { ...live, assigneeId: null } }),
    prisma.ticket.count({ where: { ...live, assigneeId: ctx.userId } }),
    prisma.membership.count({ where: { organizationId, role: { not: "CUSTOMER" } } }),
    prisma.document.count({ where: { organizationId, status: "READY" } }),
    prisma.ticket.findMany({
      where: { organizationId, archivedAt: null },
      orderBy: { lastMessageAt: "desc" },
      take: 6,
      select: {
        id: true, number: true, subject: true, status: true, priority: true,
        needsHuman: true, lastMessageAt: true,
        customer: { select: { name: true } },
        assignee: { select: { name: true } },
      },
    }),
  ]);

  return { counts: { open, needsHuman, unassigned, mine, members, documents }, recent };
}

// ─── Analytics ──────────────────────────────────────────────────────────────

/**
 * How each conversation was handled. "Assistant only" means the AI replied and
 * nobody had to step in: no handoff, no takeover, not flagged for a person.
 * Every other conversation counts as handled by the team, including ones the
 * team opened itself or that arrived while the assistant was switched off.
 * One SQL expression, so the chart and the headline rate can never disagree.
 */
const ASSISTANT_ONLY = `
  EXISTS (SELECT 1 FROM "Message" m WHERE m."ticketId" = t."id" AND m."authorType" = 'AI')
  AND t."agentTakeoverAt" IS NULL
  AND t."needsHuman" = false
  AND NOT EXISTS (SELECT 1 FROM "TicketEvent" e WHERE e."ticketId" = t."id" AND e."type" = 'AI_HANDOFF')`;

type DayRow = { day: Date; assistant: bigint; team: bigint };
type SummaryRow = {
  created: bigint;
  assistant: bigint;
  resolved: bigint;
  median_first_reply: number | null;
  median_person_reply: number | null;
  person_replied: bigint;
};

export async function getAnalytics(ctx: TenantContext, days: AnalyticsRange) {
  if (!can(ctx.role, "analytics:read")) throw new ForbiddenError();
  const org = ctx.organizationId;
  // Whole UTC days: today plus the previous days-1, so a 7-day view is 7 bars.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const since = new Date(today.getTime() - (days - 1) * 86_400_000);

  const [daily, [summary], ratings, reasons, gaps] = await Promise.all([
    prisma.$queryRawUnsafe<DayRow[]>(
      `SELECT d.day,
              count(t."id") FILTER (WHERE ${ASSISTANT_ONLY}) AS assistant,
              count(t."id") FILTER (WHERE t."id" IS NOT NULL AND NOT (${ASSISTANT_ONLY})) AS team
         FROM generate_series($2::timestamptz, $3::timestamptz, interval '1 day') AS d(day)
         LEFT JOIN "Ticket" t
           ON t."organizationId" = $1 AND t."archivedAt" IS NULL
          AND t."createdAt" >= d.day AND t."createdAt" < d.day + interval '1 day'
        GROUP BY d.day ORDER BY d.day`,
      org, since, today,
    ),
    prisma.$queryRawUnsafe<SummaryRow[]>(
      `WITH scoped AS (
         SELECT t.*, (${ASSISTANT_ONLY}) AS assistant_only,
                (SELECT min(m."createdAt") FROM "Message" m
                  WHERE m."ticketId" = t."id" AND m."authorType" = 'AGENT' AND m."isInternal" = false) AS person_reply_at
           FROM "Ticket" t
          WHERE t."organizationId" = $1 AND t."archivedAt" IS NULL AND t."createdAt" >= $2
       )
       SELECT count(*) AS created,
              count(*) FILTER (WHERE assistant_only) AS assistant,
              count(*) FILTER (WHERE status IN ('RESOLVED', 'CLOSED')) AS resolved,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM "firstResponseAt" - "createdAt"))
                FILTER (WHERE "firstResponseAt" IS NOT NULL) AS median_first_reply,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM person_reply_at - "createdAt"))
                FILTER (WHERE person_reply_at IS NOT NULL) AS median_person_reply,
              count(*) FILTER (WHERE person_reply_at IS NOT NULL) AS person_replied
         FROM scoped`,
      org, since,
    ),
    prisma.aiFeedback.groupBy({
      by: ["rating"],
      where: { organizationId: org, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.ticketEvent.groupBy({
      by: ["toValue"],
      where: { organizationId: org, type: "AI_HANDOFF", createdAt: { gte: since }, ticket: { archivedAt: null } },
      _count: { _all: true },
    }),
    prisma.ticketEvent.findMany({
      where: {
        organizationId: org,
        type: "AI_HANDOFF",
        toValue: { in: ["no-sources", "not-answerable"] },
        createdAt: { gte: since },
        ticket: { archivedAt: null },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        toValue: true,
        createdAt: true,
        ticket: { select: { id: true, number: true, subject: true } },
      },
    }),
  ]);

  // The same question asked five times is one missing article, not five rows.
  const grouped = new Map<string, { subject: string; count: number; latest: (typeof gaps)[number] }>();
  for (const g of gaps) {
    const key = g.ticket.subject.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
    const entry = grouped.get(key);
    if (entry) entry.count += 1;
    else grouped.set(key, { subject: g.ticket.subject, count: 1, latest: g });
  }
  const topGaps = [...grouped.values()]
    .sort((a, b) => b.count - a.count || b.latest.createdAt.getTime() - a.latest.createdAt.getTime())
    .slice(0, 6);

  const created = Number(summary?.created ?? 0);
  const assistant = Number(summary?.assistant ?? 0);
  const helpful = ratings.find((r) => r.rating === "HELPFUL")?._count._all ?? 0;
  const notHelpful = ratings.find((r) => r.rating === "NOT_HELPFUL")?._count._all ?? 0;

  return {
    days,
    since,
    daily: daily.map((d) => ({ day: d.day, assistant: Number(d.assistant), team: Number(d.team) })),
    totals: {
      created,
      assistant,
      team: created - assistant,
      resolved: Number(summary?.resolved ?? 0),
      assistantRate: created ? assistant / created : null,
      medianFirstReplySeconds: summary?.median_first_reply ?? null,
      medianPersonReplySeconds: summary?.median_person_reply ?? null,
      personReplied: Number(summary?.person_replied ?? 0),
    },
    ratings: { helpful, notHelpful },
    handoffReasons: reasons
      .map((r) => ({ reason: r.toValue ?? "unspecified", count: r._count._all }))
      .sort((a, b) => b.count - a.count),
    gaps: topGaps.map((g) => ({
      subject: g.subject,
      count: g.count,
      reason: g.latest.toValue!,
      at: g.latest.createdAt,
      ticket: g.latest.ticket,
    })),
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;
