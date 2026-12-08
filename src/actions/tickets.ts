"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { isStaff } from "@/lib/auth/permissions";
import { toFormState, type FormState } from "@/lib/form-state";
import { requireTenant } from "@/lib/tenant/context";
import {
  assignTicketSchema,
  createMessageSchema,
  createTicketSchema,
  ticketId as ticketIdSchema,
  updateTicketSchema,
} from "@/lib/validation/ticket";
import {
  addMessage,
  assignTicket,
  createTicket,
  markTicketRead,
  setTicketArchived,
  takeOverTicket,
  updateTicket,
} from "@/services/ticket.service";
import { rateAiAnswer, respondToCustomer } from "@/services/ai.service";

/* Same rules as the API routes: authenticate, resolve tenant, validate, call the service. */

function refresh(id?: string) {
  revalidatePath("/tickets");
  revalidatePath("/dashboard");
  revalidatePath("/support");
  if (id) {
    revalidatePath(`/tickets/${id}`);
    revalidatePath(`/support/${id}`);
  }
}

export async function createTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    subject: String(formData.get("subject") ?? ""),
    body: String(formData.get("body") ?? ""),
    priority: String(formData.get("priority") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
  };
  let path: string;
  try {
    const ctx = await requireTenant("ticket:create");
    const input = createTicketSchema.parse({
      subject: values.subject,
      body: values.body,
      priority: values.priority || undefined,
      customerId: values.customerId || undefined,
    });
    const ticket = await createTicket(ctx, input);
    path = isStaff(ctx.role) ? `/tickets/${ticket.id}` : `/support/${ticket.id}`;
    // The assistant drafts a reply after the response is sent.
    if (ctx.role === "CUSTOMER") after(() => respondToCustomer(ctx.organizationId, ticket.id));
  } catch (error) {
    return toFormState(error, values);
  }
  refresh();
  redirect(path);
}

export async function replyAction(ticketId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = { body: String(formData.get("body") ?? "") };
  try {
    const ctx = await requireTenant("ticket:reply");
    const input = createMessageSchema.parse({ body: values.body, internal: formData.get("internal") === "true" });
    const id = ticketIdSchema.parse(ticketId);
    await addMessage(ctx, id, input);
    if (ctx.role === "CUSTOMER") after(() => respondToCustomer(ctx.organizationId, id));
  } catch (error) {
    return toFormState(error, values);
  }
  refresh(ticketId);
  return { ok: true };
}

export async function updateTicketAction(ticketId: string, patch: Record<string, string>): Promise<FormState> {
  try {
    const ctx = await requireTenant("ticket:update");
    await updateTicket(ctx, ticketIdSchema.parse(ticketId), updateTicketSchema.parse(patch));
  } catch (error) {
    return toFormState(error);
  }
  refresh(ticketId);
  return { ok: true, message: "Ticket updated." };
}

export async function assignTicketAction(ticketId: string, assigneeId: string | null): Promise<FormState> {
  try {
    const ctx = await requireTenant("ticket:assign");
    const input = assignTicketSchema.parse({ assigneeId });
    await assignTicket(ctx, ticketIdSchema.parse(ticketId), input.assigneeId);
  } catch (error) {
    return toFormState(error);
  }
  refresh(ticketId);
  return { ok: true, message: assigneeId ? "Ticket assigned." : "Ticket unassigned." };
}

export async function takeOverAction(ticketId: string): Promise<FormState> {
  try {
    const ctx = await requireTenant("ticket:update");
    await takeOverTicket(ctx, ticketIdSchema.parse(ticketId));
  } catch (error) {
    return toFormState(error);
  }
  refresh(ticketId);
  return { ok: true, message: "You've taken over this conversation. The AI won't reply to it." };
}

export async function archiveTicketAction(ticketId: string, archived: boolean): Promise<FormState> {
  try {
    const ctx = await requireTenant("ticket:archive");
    await setTicketArchived(ctx, ticketIdSchema.parse(ticketId), archived);
  } catch (error) {
    return toFormState(error);
  }
  refresh(ticketId);
  return { ok: true, message: archived ? "Ticket archived." : "Ticket restored." };
}

/** Called when a conversation is opened. Failures are ignored: read state is cosmetic. */
export async function markReadAction(ticketId: string): Promise<void> {
  try {
    const ctx = await requireTenant();
    const { marked } = await markTicketRead(ctx, ticketIdSchema.parse(ticketId));
    if (marked > 0) refresh();
  } catch {
    // ignore
  }
}

/** Customer feedback on an AI answer: "helpful" resolves, "not helpful" brings in a person. */
export async function rateAnswerAction(ticketId: string, messageId: string, rating: "HELPFUL" | "NOT_HELPFUL"): Promise<FormState> {
  try {
    const ctx = await requireTenant("ticket:reply");
    await rateAiAnswer(ctx, ticketIdSchema.parse(ticketId), ticketIdSchema.parse(messageId), rating === "HELPFUL" ? "HELPFUL" : "NOT_HELPFUL");
  } catch (error) {
    return toFormState(error);
  }
  refresh(ticketId);
  return { ok: true };
}
