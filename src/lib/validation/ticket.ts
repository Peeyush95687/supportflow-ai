import { z } from "zod";

const id = z.string().min(1).max(64).regex(/^[a-z0-9]+$/i, "Invalid id.");
export const statusSchema = z.enum(["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"]);
export const prioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

const body = z.string().trim().min(1, "Write a message.").max(5000, "Keep messages under 5,000 characters.");

export const createTicketSchema = z.object({
  subject: z.string().trim().min(3, "Use at least 3 characters.").max(150),
  body,
  priority: prioritySchema.optional(),
  /** Staff only: who the ticket is for. Ignored for customers (always themselves). */
  customerId: id.optional(),
});

export const updateTicketSchema = z
  .object({
    subject: z.string().trim().min(3).max(150),
    status: statusSchema,
    priority: prioritySchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

export const assignTicketSchema = z.object({ assigneeId: id.nullable() });

export const createMessageSchema = z.object({
  body,
  internal: z.boolean().default(false),
});

/** Query string for GET /api/tickets and the /tickets page. Unknown values fall back to defaults. */
export const listTicketsQuerySchema = z.object({
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",") : []))
    .pipe(z.array(statusSchema).max(5))
    .catch([]),
  priority: prioritySchema.optional().catch(undefined),
  assignee: z.union([z.literal("me"), z.literal("unassigned"), id]).optional().catch(undefined),
  needsHuman: z.enum(["true"]).optional().catch(undefined),
  archived: z.enum(["true"]).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
});

export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>;
export const ticketId = id;
