import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isStaff } from "@/lib/auth/permissions";
import type { TenantContext } from "@/lib/tenant/context";

const LIST_LIMIT = 20;

/**
 * Notifications always belong to one user in one workspace: every query here
 * filters on both, so a member of two workspaces never sees the other's alerts.
 */
function scope(ctx: TenantContext) {
  return { userId: ctx.userId, organizationId: ctx.organizationId };
}

/** Customers read tickets in the portal, not the staff app. */
function linkFor(ctx: TenantContext, link: string | null) {
  if (!link) return null;
  return isStaff(ctx.role) ? link : link.replace(/^\/tickets\//, "/support/");
}

export async function listNotifications(ctx: TenantContext) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: scope(ctx),
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
      select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where: { ...scope(ctx), readAt: null } }),
  ]);
  return { unread, items: items.map((n) => ({ ...n, link: linkFor(ctx, n.link) })) };
}

/** Marks the given notifications (or all of them) read. Returns the new unread count. */
export async function markNotificationsRead(ctx: TenantContext, ids: string[] | "all") {
  await prisma.notification.updateMany({
    where: { ...scope(ctx), readAt: null, ...(ids === "all" ? {} : { id: { in: ids } }) },
    data: { readAt: new Date() },
  });
  return { unread: await prisma.notification.count({ where: { ...scope(ctx), readAt: null } }) };
}

/**
 * A cheap fingerprint of everything the caller can see change: tickets,
 * messages and their own notifications. The client polls it and refreshes the
 * page only when it moves, so idle tabs cost one small query per poll and no
 * re-render. Same tenant scoping as the ticket list: customers see only their
 * own tickets and never internal notes.
 */
export async function getUpdateCursor(ctx: TenantContext) {
  const org = ctx.organizationId;
  const staff = isStaff(ctx.role);
  const customer = staff ? null : ctx.userId;

  const [row] = await prisma.$queryRaw<{ tickets: Date | null; messages: Date | null; count: bigint; unread: bigint }[]>`
    SELECT
      (SELECT max(t."updatedAt") FROM "Ticket" t
        WHERE t."organizationId" = ${org} AND (${customer}::text IS NULL OR t."customerId" = ${customer})) AS tickets,
      (SELECT max(m."createdAt") FROM "Message" m JOIN "Ticket" t ON t."id" = m."ticketId"
        WHERE m."organizationId" = ${org}
          AND (${customer}::text IS NULL OR (t."customerId" = ${customer} AND m."isInternal" = false))) AS messages,
      (SELECT count(*) FROM "Ticket" t
        WHERE t."organizationId" = ${org} AND t."archivedAt" IS NULL
          AND (${customer}::text IS NULL OR t."customerId" = ${customer})) AS count,
      (SELECT count(*) FROM "Notification" n
        WHERE n."organizationId" = ${org} AND n."userId" = ${ctx.userId} AND n."readAt" IS NULL) AS unread`;

  const unread = Number(row?.unread ?? 0);
  const cursor = [row?.tickets?.getTime() ?? 0, row?.messages?.getTime() ?? 0, Number(row?.count ?? 0), unread].join(".");
  return { cursor, unread };
}
