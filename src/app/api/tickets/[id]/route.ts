import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { ticketId, updateTicketSchema } from "@/lib/validation/ticket";
import { getTicketDetail, setTicketArchived, updateTicket } from "@/services/ticket.service";

type Ctx = RouteContext<"/api/tickets/[id]">;

/** GET /api/tickets/:id — ticket, conversation and (staff only) activity history. */
export const GET = apiHandler(async (_request, { params }: Ctx) => {
  const ctx = await requireTenant();
  return ok(await getTicketDetail(ctx, ticketId.parse((await params).id)));
});

/** PATCH /api/tickets/:id — change subject, status or priority (staff). */
export const PATCH = apiHandler(async (request, { params }: Ctx) => {
  const ctx = await requireTenant("ticket:update");
  const input = await parseJson(request, updateTicketSchema);
  return ok(await updateTicket(ctx, ticketId.parse((await params).id), input));
});

/** DELETE /api/tickets/:id — archive (soft delete). Restore with POST /api/tickets/:id/restore. */
export const DELETE = apiHandler(async (_request, { params }: Ctx) => {
  const ctx = await requireTenant("ticket:archive");
  return ok(await setTicketArchived(ctx, ticketId.parse((await params).id), true));
});
