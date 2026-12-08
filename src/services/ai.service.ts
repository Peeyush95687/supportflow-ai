import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { aiAvailable, answerProvider, minRelevance } from "@/lib/ai";
import { renumberCitations, type AnswerDraft, type HandoffReason, type Turn } from "@/lib/ai/answer";
import { AiProviderError } from "@/lib/ai/gemini";
import { prisma } from "@/lib/db/prisma";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { citationLocation } from "@/lib/knowledge/display";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { lifecycleTimestamps } from "@/lib/tickets/workflow";
import type { TenantContext } from "@/lib/tenant/context";
import { searchKnowledge, type SearchHit } from "./knowledge.service";

type Db = Prisma.TransactionClient;

/** What the customer sees when the AI steps aside. Specific, no apology theatre. */
const HANDOFF_MESSAGES: Record<HandoffReason, string> = {
  "no-sources": "I couldn't find this in our help articles, so I've passed your question to our support team. They'll reply here.",
  "not-answerable": "Our help articles don't answer this one reliably, so I've passed it to our support team. They'll reply here.",
  "needs-person": "This needs someone on our team, so I've passed it to them. They'll reply here.",
  "customer-requested": "Got it. I've asked someone from our support team to take over. They'll reply here.",
  "ai-error": "I couldn't put an answer together just now, so I've passed your question to our support team. They'll reply here.",
  "rate-limited": "We're busier than usual, so I've passed your question straight to our support team. They'll reply here.",
  blocked: "I can't help with this one automatically, so I've passed it to our support team. They'll reply here.",
};

/** Stored on AI messages. Built from retrieved chunks, never from model output. */
export type MessageSource = { n: number; documentId: string; chunkId: string; title: string; location: string | null; snippet: string };

/** How long after a customer message the UI shows "the assistant is looking". */
export const AI_PENDING_WINDOW_MS = 90_000;

/** Can the assistant still answer on this ticket? Shared by the UI hint and the responder. */
export function aiMayAnswer(
  org: { aiEnabled: boolean },
  ticket: { needsHuman: boolean; agentTakeoverAt: Date | null; status: string; archivedAt: Date | null },
) {
  return (
    org.aiEnabled && aiAvailable() && !ticket.needsHuman && !ticket.agentTakeoverAt &&
    ticket.status !== "CLOSED" && ticket.status !== "RESOLVED" && !ticket.archivedAt
  );
}

/**
 * Answers the customer's latest message, or hands the ticket to a person.
 * Runs after the response (next/server `after`) and never throws.
 */
export async function respondToCustomer(organizationId: string, ticketId: string): Promise<void> {
  try {
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
      select: {
        id: true, subject: true, status: true, needsHuman: true, agentTakeoverAt: true, archivedAt: true,
        organization: { select: { name: true, aiEnabled: true } },
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { id: true, body: true, authorType: true },
        },
      },
    });
    if (!ticket || !aiMayAnswer(ticket.organization, ticket)) return;

    const [latest, ...earlier] = ticket.messages;
    if (!latest || latest.authorType !== "CUSTOMER") return; // already answered, or nothing to answer

    try {
      await enforceRateLimit(`ai-answer:${organizationId}`, RATE_LIMITS.aiAnswer);
    } catch (error) {
      if (error instanceof RateLimitError) return void (await handOff(organizationId, ticketId, latest.id, "rate-limited"));
      throw error;
    }

    const history: Turn[] = earlier
      .reverse()
      .map((m) => ({ from: m.authorType === "CUSTOMER" ? ("customer" as const) : ("support" as const), text: m.body.slice(0, 1500) }));
    const isFirst = earlier.length === 0;
    // The subject carries context on the first message ("Invoice" + "I was charged twice").
    const query = isFirst ? `${ticket.subject}\n${latest.body}` : `${latest.body}\n${earlier.find((m) => m.authorType === "CUSTOMER")?.body ?? ""}`;

    const hits = (await searchKnowledge(organizationId, query.slice(0, 2000), 6)).filter((h) => h.score >= minRelevance());
    if (hits.length === 0) return void (await handOff(organizationId, ticketId, latest.id, "no-sources"));

    let draft: AnswerDraft;
    try {
      draft = await answerProvider()!.answer({
        organizationName: ticket.organization.name,
        question: isFirst ? `${ticket.subject}\n\n${latest.body}` : latest.body,
        history,
        passages: hits.map((h) => ({ title: h.title, location: citationLocation(h.title, h.heading, h.pageNumber), content: h.content })),
      });
    } catch (error) {
      if (!(error instanceof AiProviderError)) console.error("[ai] answer failed", ticketId, error);
      else console.warn("[ai] answer failed:", error.message);
      draft = { kind: "handoff", reason: "ai-error" };
    }

    if (draft.kind === "handoff") return void (await handOff(organizationId, ticketId, latest.id, draft.reason));
    await postAnswer(organizationId, ticketId, latest.id, draft, hits);
  } catch (error) {
    console.error("[ai] respondToCustomer failed", ticketId, error);
    // Last resort: make sure the customer isn't left waiting on a silent assistant.
    await handOff(organizationId, ticketId, null, "ai-error").catch(() => {});
  }
}

/**
 * Locks the ticket and checks nothing changed while the model was thinking:
 * an agent took over or replied, or the customer wrote again. If so, the
 * draft is dropped (the newer message gets its own run).
 */
async function lockIfStillCurrent(tx: Db, organizationId: string, ticketId: string, answeringMessageId: string | null) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} AND "organizationId" = ${organizationId} FOR UPDATE`;
  if (!row) return null;
  const ticket = await tx.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    select: {
      status: true, needsHuman: true, agentTakeoverAt: true, archivedAt: true, assigneeId: true, firstResponseAt: true,
      resolvedAt: true, closedAt: true,
      organization: { select: { aiEnabled: true } },
      messages: { where: { isInternal: false }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } },
    },
  });
  if (answeringMessageId && ticket.messages[0]?.id !== answeringMessageId) return null;
  if (!aiMayAnswer(ticket.organization, ticket)) return null;
  return ticket;
}

async function postAnswer(
  organizationId: string,
  ticketId: string,
  answeringMessageId: string,
  draft: Extract<AnswerDraft, { kind: "answer" }>,
  hits: SearchHit[],
) {
  const { text, order } = renumberCitations(draft.text, draft.cited);
  const sources: MessageSource[] = order.map((passageNumber, i) => {
    const hit = hits[passageNumber - 1];
    return {
      n: i + 1,
      documentId: hit.documentId,
      chunkId: hit.chunkId,
      title: hit.title,
      location: citationLocation(hit.title, hit.heading, hit.pageNumber),
      snippet: hit.content.slice(0, 280),
    };
  });

  await prisma.$transaction(async (tx) => {
    const ticket = await lockIfStillCurrent(tx, organizationId, ticketId, answeringMessageId);
    if (!ticket) return;
    const now = new Date();
    await tx.message.create({
      data: { organizationId, ticketId, authorType: "AI", body: text, sources, createdAt: now },
    });
    if (draft.alsoNeedsPerson) {
      // Answered what the docs cover; a person follows up on the rest.
      await markHandedOff(tx, organizationId, ticketId, ticket.assigneeId, "needs-person");
      await tx.ticket.update({ where: { id: ticketId }, data: { lastMessageAt: now, firstResponseAt: ticket.firstResponseAt ?? now } });
    } else {
      await tx.ticket.update({
        where: { id: ticketId },
        data: { status: "WAITING", lastMessageAt: now, firstResponseAt: ticket.firstResponseAt ?? now },
      });
      if (ticket.status !== "WAITING") {
        await tx.ticketEvent.create({
          data: { organizationId, ticketId, type: "STATUS_CHANGED", fromValue: ticket.status, toValue: "WAITING", actorId: null },
        });
      }
    }
  });
}

async function handOff(organizationId: string, ticketId: string, answeringMessageId: string | null, reason: HandoffReason) {
  await prisma.$transaction(async (tx) => {
    const ticket = await lockIfStillCurrent(tx, organizationId, ticketId, answeringMessageId);
    if (!ticket) return;
    const now = new Date();
    await tx.message.create({
      data: { organizationId, ticketId, authorType: "AI", body: HANDOFF_MESSAGES[reason], createdAt: now },
    });
    await tx.ticket.update({ where: { id: ticketId }, data: { lastMessageAt: now } });
    await markHandedOff(tx, organizationId, ticketId, ticket.assigneeId, reason);
  });
}

/** needsHuman + OPEN, an AI_HANDOFF event with the reason, and notifications for the people who'll pick it up. */
async function markHandedOff(tx: Db, organizationId: string, ticketId: string, assigneeId: string | null, reason: HandoffReason, actorId: string | null = null) {
  const current = await tx.ticket.findUniqueOrThrow({ where: { id: ticketId }, select: { status: true, number: true, subject: true } });
  await tx.ticket.update({ where: { id: ticketId }, data: { needsHuman: true, status: "OPEN" } });
  await tx.ticketEvent.create({ data: { organizationId, ticketId, type: "AI_HANDOFF", toValue: reason, actorId } });
  if (current.status !== "OPEN") {
    await tx.ticketEvent.create({
      data: { organizationId, ticketId, type: "STATUS_CHANGED", fromValue: current.status, toValue: "OPEN", actorId },
    });
  }

  // The assignee if there is one, otherwise everyone who can pick it up.
  const recipients = assigneeId
    ? [assigneeId]
    : (await tx.membership.findMany({
        where: { organizationId, role: { in: ["OWNER", "ADMIN", "AGENT"] } },
        select: { userId: true },
        take: 25,
      })).map((m) => m.userId);
  if (recipients.length) {
    await tx.notification.createMany({
      data: recipients.map((userId) => ({
        organizationId,
        userId,
        type: "HANDOFF_REQUESTED" as const,
        title: `#${String(current.number).padStart(4, "0")} needs a person: ${current.subject}`.slice(0, 200),
        link: `/tickets/${ticketId}`,
      })),
    });
  }
}

/**
 * A customer rates an AI answer. "Helpful" resolves the ticket; "not helpful"
 * hands it to a person straight away (no second AI attempt).
 */
export async function rateAiAnswer(ctx: TenantContext, ticketId: string, messageId: string, rating: "HELPFUL" | "NOT_HELPFUL") {
  if (ctx.role !== "CUSTOMER") throw new ForbiddenError("Only the customer can rate the assistant's answers.");

  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Ticket"
      WHERE "id" = ${ticketId} AND "organizationId" = ${ctx.organizationId} AND "customerId" = ${ctx.userId} AND "archivedAt" IS NULL
      FOR UPDATE`;
    if (!row) throw new NotFoundError("Ticket");
    const message = await tx.message.findFirst({
      where: { id: messageId, ticketId, organizationId: ctx.organizationId, authorType: "AI", isInternal: false },
      select: { id: true, sources: true },
    });
    if (!message) throw new NotFoundError("Message");
    if (!Array.isArray(message.sources) || message.sources.length === 0) {
      throw new ValidationError("Only answers from the knowledge base can be rated.");
    }
    const existing = await tx.aiFeedback.findUnique({ where: { messageId_userId: { messageId, userId: ctx.userId } } });
    if (existing) throw new ConflictError("You've already rated this answer.");

    await tx.aiFeedback.create({
      data: { organizationId: ctx.organizationId, ticketId, messageId, userId: ctx.userId, rating },
    });

    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { id: ticketId },
      select: { status: true, needsHuman: true, assigneeId: true, resolvedAt: true, closedAt: true },
    });
    if (rating === "HELPFUL") {
      if (ticket.status !== "RESOLVED" && ticket.status !== "CLOSED" && !ticket.needsHuman) {
        await tx.ticket.update({
          where: { id: ticketId },
          data: { status: "RESOLVED", ...lifecycleTimestamps("RESOLVED", ticket) },
        });
        await tx.ticketEvent.create({
          data: { organizationId: ctx.organizationId, ticketId, type: "STATUS_CHANGED", fromValue: ticket.status, toValue: "RESOLVED", actorId: ctx.userId },
        });
      }
    } else if (!ticket.needsHuman) {
      const now = new Date();
      await tx.message.create({
        data: { organizationId: ctx.organizationId, ticketId, authorType: "AI", body: HANDOFF_MESSAGES["customer-requested"], createdAt: now },
      });
      await tx.ticket.update({ where: { id: ticketId }, data: { lastMessageAt: now } });
      await markHandedOff(tx, ctx.organizationId, ticketId, ticket.assigneeId, "customer-requested", ctx.userId);
    }
    return { rating };
  });
}

/** Will the assistant answer new conversations in this workspace right now? */
export async function assistantAvailable(organizationId: string): Promise<boolean> {
  if (!aiAvailable()) return false;
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { aiEnabled: true } });
  return org?.aiEnabled ?? false;
}
