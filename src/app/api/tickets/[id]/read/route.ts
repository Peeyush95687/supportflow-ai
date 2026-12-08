import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { ticketId } from "@/lib/validation/ticket";
import { markTicketRead } from "@/services/ticket.service";

/** POST /api/tickets/:id/read — mark the other side's messages as read for the caller. */
export const POST = apiHandler(async (_request, { params }: RouteContext<"/api/tickets/[id]/read">) => {
  const ctx = await requireTenant();
  return ok(await markTicketRead(ctx, ticketId.parse((await params).id)));
});
