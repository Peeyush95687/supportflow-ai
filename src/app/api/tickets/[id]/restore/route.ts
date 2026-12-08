import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { ticketId } from "@/lib/validation/ticket";
import { setTicketArchived } from "@/services/ticket.service";

/** POST /api/tickets/:id/restore — undo an archive. */
export const POST = apiHandler(async (_request, { params }: RouteContext<"/api/tickets/[id]/restore">) => {
  const ctx = await requireTenant("ticket:archive");
  return ok(await setTicketArchived(ctx, ticketId.parse((await params).id), false));
});
