import "server-only";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { TicketEventType, TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { AI_PENDING_WINDOW_MS, aiMayAnswer } from "./ai.service";
import { can, isStaff, STAFF_ROLES } from "@/lib/auth/permissions";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { TenantContext } from "@/lib/tenant/context";
import { afterCustomerReply, afterStaffReply, lifecycleTimestamps } from "@/lib/tickets/workflow";
import type { createTicketSchema, ListTicketsQuery, updateTicketSchema } from "@/lib/validation/ticket";
import { recordAudit } from "./audit.service";

type Db = Prisma.TransactionClient;
const PAGE_SIZE = 20;

/*
 * Every query here starts from a TenantContext. Staff see every ticket in
 * their organization; customers only their own, and never internal notes or
 * archived tickets. A ticket outside that scope is reported as "not found".
 */

function scopeFor(ctx: TenantContext, includeArchived = false): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = { organizationId: ctx.organizationId };
  if (!isStaff(ctx.role)) {
    where.customerId = ctx.userId;
    where.archivedAt = null;
  } else if (!includeArchived) {
    where.archivedAt = null;
  }
  return where;
}

async function findTicketForUpdate(db: Db, ctx: TenantContext, ticketId: string, includeArchived = false) {
  const ticket = await db.ticket.findFirst({
    where: { id: ticketId, ...scopeFor(ctx, includeArchived) },
    select: {
      id: true, number: true, status: true, priority: true, subject: true,
      customerId: true, assigneeId: true, needsHuman: true, agentTakeoverAt: true,
      firstResponseAt: true, resolvedAt: true, closedAt: true, archivedAt: true,
    },
  });
  if (!ticket) throw new NotFoundError("Ticket");
  return ticket;
}

function event(
  ctx: TenantContext,
  ticketId: string,
  type: TicketEventType,
  extra: { fromValue?: string | null; toValue?: string | null; metadata?: Prisma.InputJsonValue; actorId?: string | null } = {},
): Prisma.TicketEventCreateManyInput {
  return {
    organizationId: ctx.organizationId,
    ticketId,
    type,
    actorId: extra.actorId === undefined ? ctx.userId : extra.actorId,
    fromValue: extra.fromValue ?? null,
    toValue: extra.toValue ?? null,
    metadata: extra.metadata,
  };
}

async function notify(
  db: Db,
  ctx: TenantContext,
  userId: string | null,
  data: { type: "TICKET_ASSIGNED" | "TICKET_REPLY"; title: string; ticketId: string },
) {
  if (!userId || userId === ctx.userId) return;
  await db.notification.create({
    data: {
      organizationId: ctx.organizationId,
      userId,
      type: data.type,
      title: data.title,
      link: `/tickets/${data.ticketId}`,
    },
  });
}

// ─── Queries ────────────────────────────────────────────────────────────────

export async function listTickets(ctx: TenantContext, query: ListTicketsQuery) {
  const staff = isStaff(ctx.role);
  if (!can(ctx.role, staff ? "ticket:read_all" : "ticket:read_own")) throw new ForbiddenError();

  const where: Prisma.TicketWhereInput = scopeFor(ctx, staff && query.archived === "true");
  if (staff && query.archived === "true") where.archivedAt = { not: null };
  if (query.status.length) where.status = { in: query.status };
  if (query.priority) where.priority = query.priority;
  if (staff && query.needsHuman === "true") {
    where.needsHuman = true;
    where.status = { in: query.status.length ? query.status : ["OPEN", "IN_PROGRESS", "WAITING"] };
  }
  if (staff && query.assignee) {
    where.assigneeId =
      query.assignee === "me" ? ctx.userId : query.assignee === "unassigned" ? null : query.assignee;
  }
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    const numeric = Number(query.q.replace(/^#0*/, ""));
    where.OR = [
      { subject: contains },
      { customer: { OR: [{ name: contains }, { email: contains }] } },
      { messages: { some: { body: contains, ...(staff ? {} : { isInternal: false }) } } },
      ...(Number.isInteger(numeric) && numeric > 0 ? [{ number: numeric }] : []),
    ];
  }

  // Unread = messages from "the other side" that this viewer hasn't seen.
  const unreadWhere: Prisma.MessageWhereInput = staff
    ? { authorType: "CUSTOMER", readAt: null }
    : { authorType: { in: ["AGENT", "AI", "SYSTEM"] }, isInternal: false, readAt: null };

  const [total, tickets] = await Promise.all([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, number: true, subject: true, status: true, priority: true,
        needsHuman: true, lastMessageAt: true, createdAt: true, archivedAt: true,
        customer: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true } },
        messages: {
          where: staff ? {} : { isInternal: false },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { body: true, authorType: true, isInternal: true },
        },
        _count: { select: { messages: { where: unreadWhere } } },
      },
    }),
  ]);

  return {
    tickets: tickets.map(({ messages, _count, ...t }) => ({
      ...t,
      lastMessage: messages[0] ?? null,
      unread: _count.messages,
    })),
    page: query.page,
    pageSize: PAGE_SIZE,
    total,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getTicketDetail(ctx: TenantContext, ticketId: string) {
  const staff = isStaff(ctx.role);
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, ...scopeFor(ctx, staff) },
    select: {
      id: true, number: true, subject: true, status: true, priority: true, channel: true,
      needsHuman: true, agentTakeoverAt: true, firstResponseAt: true, lastMessageAt: true,
      resolvedAt: true, closedAt: true, archivedAt: true, createdAt: true,
      customer: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true, email: true } },
      messages: {
        where: staff ? {} : { isInternal: false },
        orderBy: { createdAt: "asc" },
        select: {
          id: true, body: true, authorType: true, isInternal: true, sources: true,
          readAt: true, createdAt: true,
          author: { select: { id: true, name: true } },
          aiFeedback: { select: { rating: true } },
        },
      },
      organization: { select: { aiEnabled: true } },
    },
  });
  if (!ticket) throw new NotFoundError("Ticket");

  // "The assistant is looking into this": the customer wrote last, recently,
  // and the AI is still allowed to answer. Drives a short auto-refresh.
  const lastPublic = ticket.messages.findLast((m) => !m.isInternal);
  const aiPending =
    lastPublic?.authorType === "CUSTOMER" &&
    Date.now() - lastPublic.createdAt.getTime() < AI_PENDING_WINDOW_MS &&
    aiMayAnswer(ticket.organization, ticket);

  // Activity history is staff-only.
  const events = staff
    ? await prisma.ticketEvent.findMany({
        where: { ticketId: ticket.id, organizationId: ctx.organization.id },
        orderBy: { createdAt: "asc" },
        select: {
          id: true, type: true, fromValue: true, toValue: true, metadata: true, createdAt: true,
          actor: { select: { id: true, name: true } },
        },
      })
    : [];
  // Assignment events store user IDs; resolve them to names for the timeline.
  const userIds = [
    ...new Set(
      events
        .filter((e) => e.type === "ASSIGNED" || e.type === "UNASSIGNED")
        .flatMap((e) => [e.fromValue, e.toValue])
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const names = userIds.length
    ? Object.fromEntries(
        (await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })).map(
          (u) => [u.id, u.name],
        ),
      )
    : {};

  return { ...ticket, events, aiPending, userNames: names as Record<string, string> };
}

/** Staff who can be assigned tickets in this workspace. */
export async function listAssignableMembers(ctx: TenantContext) {
  if (!isStaff(ctx.role)) throw new ForbiddenError();
  const ms = await prisma.membership.findMany({
    where: { organizationId: ctx.organizationId, role: { in: [...STAFF_ROLES] } },
    orderBy: { user: { name: "asc" } },
    select: { role: true, user: { select: { id: true, name: true, email: true } } },
  });
  return ms.map((m) => ({ ...m.user, role: m.role }));
}

/** Customers of this workspace, for "new ticket on behalf of". */
export async function listCustomers(ctx: TenantContext) {
  if (!can(ctx.role, "ticket:read_all")) throw new ForbiddenError();
  const ms = await prisma.membership.findMany({
    where: { organizationId: ctx.organizationId, role: "CUSTOMER" },
    orderBy: { user: { name: "asc" } },
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  return ms.map((m) => m.user);
}

// ─── Commands ───────────────────────────────────────────────────────────────

export async function createTicket(ctx: TenantContext, input: z.infer<typeof createTicketSchema>) {
  if (!can(ctx.role, "ticket:create")) throw new ForbiddenError();
  const staff = isStaff(ctx.role);

  let customerId = ctx.userId;
  if (staff) {
    if (!input.customerId) throw new ValidationError("Choose the customer this ticket is for.");
    const customer = await prisma.membership.findFirst({
      where: { organizationId: ctx.organizationId, userId: input.customerId, role: "CUSTOMER" },
      select: { userId: true },
    });
    if (!customer) throw new ValidationError("That customer isn't part of this workspace.");
    customerId = customer.userId;
  }

  return prisma.$transaction(async (tx) => {
    // Atomic per-tenant counter: the UPDATE takes a row lock, so concurrent
    // creates in one organization get distinct, gap-free numbers.
    const { ticketCounter: number } = await tx.organization.update({
      where: { id: ctx.organizationId },
      data: { ticketCounter: { increment: 1 } },
      select: { ticketCounter: true },
    });

    const ticket = await tx.ticket.create({
      data: {
        organizationId: ctx.organizationId,
        number,
        subject: input.subject,
        priority: staff ? (input.priority ?? "MEDIUM") : "MEDIUM", // customers can't self-escalate
        channel: staff ? "DASHBOARD" : "WIDGET",
        customerId,
        messages: {
          create: {
            organizationId: ctx.organizationId,
            authorType: staff ? "AGENT" : "CUSTOMER",
            authorId: ctx.userId,
            body: input.body,
          },
        },
      },
      select: { id: true, number: true, subject: true, status: true, priority: true },
    });
    await tx.ticketEvent.create({ data: event(ctx, ticket.id, "CREATED") });
    return ticket;
  });
}

export async function updateTicket(
  ctx: TenantContext,
  ticketId: string,
  input: z.infer<typeof updateTicketSchema>,
) {
  if (!can(ctx.role, "ticket:update")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    const current = await findTicketForUpdate(tx, ctx, ticketId);
    const data: Prisma.TicketUpdateInput = {};
    const events: Prisma.TicketEventCreateManyInput[] = [];

    if (input.subject && input.subject !== current.subject) data.subject = input.subject;
    if (input.priority && input.priority !== current.priority) {
      data.priority = input.priority;
      events.push(event(ctx, ticketId, "PRIORITY_CHANGED", { fromValue: current.priority, toValue: input.priority }));
    }
    if (input.status && input.status !== current.status) {
      data.status = input.status;
      Object.assign(data, lifecycleTimestamps(input.status, current));
      events.push(event(ctx, ticketId, "STATUS_CHANGED", { fromValue: current.status, toValue: input.status }));
    }
    if (Object.keys(data).length === 0) return current;

    const updated = await tx.ticket.update({
      where: { id: ticketId },
      data,
      select: { id: true, status: true, priority: true, subject: true },
    });
    if (events.length) await tx.ticketEvent.createMany({ data: events });
    return updated;
  });
}

export async function assignTicket(ctx: TenantContext, ticketId: string, assigneeId: string | null) {
  if (!can(ctx.role, "ticket:assign")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    const current = await findTicketForUpdate(tx, ctx, ticketId);
    if (current.assigneeId === assigneeId) return { id: ticketId, assigneeId };

    if (assigneeId) {
      const member = await tx.membership.findFirst({
        where: { organizationId: ctx.organizationId, userId: assigneeId, role: { in: [...STAFF_ROLES] } },
        select: { userId: true },
      });
      if (!member) throw new ValidationError("Tickets can only be assigned to staff in this workspace.");
    }

    await tx.ticket.update({ where: { id: ticketId }, data: { assigneeId } });
    await tx.ticketEvent.create({
      data: event(ctx, ticketId, assigneeId ? "ASSIGNED" : "UNASSIGNED", {
        fromValue: current.assigneeId,
        toValue: assigneeId,
      }),
    });
    await notify(tx, ctx, assigneeId, {
      type: "TICKET_ASSIGNED",
      title: `Ticket #${current.number} was assigned to you`,
      ticketId,
    });
    return { id: ticketId, assigneeId };
  });
}

/** An agent explicitly takes a conversation over from the AI. */
export async function takeOverTicket(ctx: TenantContext, ticketId: string) {
  if (!can(ctx.role, "ticket:update")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    const current = await findTicketForUpdate(tx, ctx, ticketId);
    if (current.agentTakeoverAt) return { id: ticketId, alreadyTakenOver: true };

    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        agentTakeoverAt: new Date(),
        needsHuman: false,
        assigneeId: current.assigneeId ?? ctx.userId,
      },
    });
    const events = [event(ctx, ticketId, "AGENT_TAKEOVER")];
    if (!current.assigneeId) events.push(event(ctx, ticketId, "ASSIGNED", { toValue: ctx.userId }));
    await tx.ticketEvent.createMany({ data: events });
    return { id: ticketId, alreadyTakenOver: false };
  });
}

export async function setTicketArchived(ctx: TenantContext, ticketId: string, archived: boolean) {
  if (!can(ctx.role, "ticket:archive")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    const current = await findTicketForUpdate(tx, ctx, ticketId, true);
    if (Boolean(current.archivedAt) === archived) return { id: ticketId, archived };

    await tx.ticket.update({ where: { id: ticketId }, data: { archivedAt: archived ? new Date() : null } });
    await tx.ticketEvent.create({ data: event(ctx, ticketId, archived ? "ARCHIVED" : "RESTORED") });
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: archived ? "ticket.archived" : "ticket.restored",
      entityType: "Ticket",
      entityId: ticketId,
      metadata: { number: current.number },
    });
    return { id: ticketId, archived };
  });
}

export async function addMessage(
  ctx: TenantContext,
  ticketId: string,
  input: { body: string; internal: boolean },
) {
  const staff = isStaff(ctx.role);
  if (!can(ctx.role, "ticket:reply")) throw new ForbiddenError();
  if (input.internal && !can(ctx.role, "ticket:internal_note")) {
    throw new ForbiddenError("Only your support team can add internal notes.");
  }

  return prisma.$transaction(async (tx) => {
    const current = await findTicketForUpdate(tx, ctx, ticketId);
    const now = new Date();
    const data: Prisma.TicketUpdateInput = {};
    const events: Prisma.TicketEventCreateManyInput[] = [];
    let nextStatus: TicketStatus = current.status;

    if (!input.internal) {
      const outcome = staff ? afterStaffReply(current.status) : afterCustomerReply(current.status);
      if (!outcome.allowed) throw new ConflictError(outcome.reason);
      nextStatus = outcome.nextStatus;
      data.lastMessageAt = now;

      if (staff) {
        if (!current.firstResponseAt) data.firstResponseAt = now;
        // Once a person replies publicly they own the conversation: the AI
        // stops answering on this ticket (it never talks over a human).
        if (!current.agentTakeoverAt) {
          data.agentTakeoverAt = now;
          data.needsHuman = false;
          events.push(event(ctx, ticketId, "AGENT_TAKEOVER"));
        }
        if (!current.assigneeId) {
          data.assignee = { connect: { id: ctx.userId } };
          events.push(event(ctx, ticketId, "ASSIGNED", { toValue: ctx.userId }));
        }
      }
      if (nextStatus !== current.status) {
        data.status = nextStatus;
        Object.assign(data, lifecycleTimestamps(nextStatus, current, now));
        events.push(event(ctx, ticketId, "STATUS_CHANGED", { fromValue: current.status, toValue: nextStatus }));
      }
    }

    const message = await tx.message.create({
      data: {
        organizationId: ctx.organizationId,
        ticketId,
        authorType: staff ? "AGENT" : "CUSTOMER",
        authorId: ctx.userId,
        body: input.body,
        isInternal: input.internal,
      },
      select: { id: true, body: true, authorType: true, isInternal: true, createdAt: true },
    });
    if (Object.keys(data).length) await tx.ticket.update({ where: { id: ticketId }, data });
    if (events.length) await tx.ticketEvent.createMany({ data: events });

    if (!staff) {
      await notify(tx, ctx, current.assigneeId, {
        type: "TICKET_REPLY",
        title: `New reply on #${current.number}: ${current.subject}`,
        ticketId,
      });
    }
    return { message, status: nextStatus };
  });
}

/** Marks the other side's messages as read for the viewer. Returns how many changed. */
export async function markTicketRead(ctx: TenantContext, ticketId: string) {
  const staff = isStaff(ctx.role);
  await findTicketForUpdate(prisma, ctx, ticketId, staff);
  const { count } = await prisma.message.updateMany({
    where: {
      ticketId,
      organizationId: ctx.organizationId,
      readAt: null,
      ...(staff
        ? { authorType: "CUSTOMER" as const }
        : { authorType: { in: ["AGENT", "AI", "SYSTEM"] as ("AGENT" | "AI" | "SYSTEM")[] }, isInternal: false }),
    },
    data: { readAt: new Date() },
  });
  return { marked: count };
}

export type TicketListResult = Awaited<ReturnType<typeof listTickets>>;
export type TicketDetail = Awaited<ReturnType<typeof getTicketDetail>>;
export type { TicketPriority, TicketStatus };
