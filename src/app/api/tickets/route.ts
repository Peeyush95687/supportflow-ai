import { after } from "next/server";
import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { createTicketSchema, listTicketsQuerySchema } from "@/lib/validation/ticket";
import { respondToCustomer } from "@/services/ai.service";
import { createTicket, listTickets } from "@/services/ticket.service";

/**
 * GET /api/tickets?status=OPEN,WAITING&priority=HIGH&assignee=me|unassigned|<id>&needsHuman=true&q=…&page=1
 * Staff see the whole workspace; customers only their own tickets.
 */
export const GET = apiHandler(async (request) => {
  const ctx = await requireTenant();
  const query = listTicketsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listTickets(ctx, query));
});

/** POST /api/tickets — customers open their own; staff open one on behalf of a customer. */
export const POST = apiHandler(async (request) => {
  const ctx = await requireTenant("ticket:create");
  const input = await parseJson(request, createTicketSchema);
  const ticket = await createTicket(ctx, input);
  if (ctx.role === "CUSTOMER") after(() => respondToCustomer(ctx.organizationId, ticket.id));
  return ok(ticket, { status: 201 });
});
