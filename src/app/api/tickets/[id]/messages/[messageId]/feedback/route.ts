import { z } from "zod";
import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { ticketId } from "@/lib/validation/ticket";
import { rateAiAnswer } from "@/services/ai.service";

const feedbackSchema = z.object({ rating: z.enum(["HELPFUL", "NOT_HELPFUL"]) });

/**
 * POST /api/tickets/:id/messages/:messageId/feedback: { rating }. The ticket's
 * customer rates an AI answer. HELPFUL resolves the ticket; NOT_HELPFUL hands
 * it to a person.
 */
export const POST = apiHandler(async (request, { params }: RouteContext<"/api/tickets/[id]/messages/[messageId]/feedback">) => {
  const ctx = await requireTenant("ticket:reply");
  const { id, messageId } = await params;
  const { rating } = await parseJson(request, feedbackSchema);
  return ok(await rateAiAnswer(ctx, ticketId.parse(id), ticketId.parse(messageId), rating), { status: 201 });
});
