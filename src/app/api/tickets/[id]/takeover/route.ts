import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { ticketId } from "@/lib/validation/ticket";
import { takeOverTicket } from "@/services/ticket.service";

/** POST /api/tickets/:id/takeover — an agent takes the conversation over from the AI. */
export const POST = apiHandler(async (_request, { params }: RouteContext<"/api/tickets/[id]/takeover">) => {
  const ctx = await requireTenant("ticket:update");
  return ok(await takeOverTicket(ctx, ticketId.parse((await params).id)));
});
