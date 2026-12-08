import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { assignTicketSchema, ticketId } from "@/lib/validation/ticket";
import { assignTicket } from "@/services/ticket.service";

/** POST /api/tickets/:id/assign — { assigneeId: string | null }. Assignee must be staff in this workspace. */
export const POST = apiHandler(async (request, { params }: RouteContext<"/api/tickets/[id]/assign">) => {
  const ctx = await requireTenant("ticket:assign");
  const { assigneeId } = await parseJson(request, assignTicketSchema);
  return ok(await assignTicket(ctx, ticketId.parse((await params).id), assigneeId));
});
