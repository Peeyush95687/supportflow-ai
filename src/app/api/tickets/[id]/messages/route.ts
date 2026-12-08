import { after } from "next/server";
import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { createMessageSchema, ticketId } from "@/lib/validation/ticket";
import { respondToCustomer } from "@/services/ai.service";
import { addMessage, getTicketDetail } from "@/services/ticket.service";

type Ctx = RouteContext<"/api/tickets/[id]/messages">;

/** GET /api/tickets/:id/messages — the conversation (internal notes hidden from customers). */
export const GET = apiHandler(async (_request, { params }: Ctx) => {
  const ctx = await requireTenant();
  const ticket = await getTicketDetail(ctx, ticketId.parse((await params).id));
  return ok(ticket.messages);
});

/** POST /api/tickets/:id/messages — { body, internal? }. Replies may change status (see lib/tickets/workflow). */
export const POST = apiHandler(async (request, { params }: Ctx) => {
  const ctx = await requireTenant("ticket:reply");
  const input = await parseJson(request, createMessageSchema);
  const id = ticketId.parse((await params).id);
  const message = await addMessage(ctx, id, input);
  // Customers get an AI reply (or a handoff) after this response is sent.
  if (ctx.role === "CUSTOMER") after(() => respondToCustomer(ctx.organizationId, id));
  return ok(message, { status: 201 });
});
