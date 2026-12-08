import { z } from "zod";
import { emailSchema } from "./auth";

const roleSchema = z.enum(["OWNER", "ADMIN", "AGENT", "CUSTOMER"]);
const cuid = z.string().min(1).max(64).regex(/^[a-z0-9]+$/i, "Invalid id.");

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters.").max(60),
});

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    supportEmail: emailSchema.nullable(),
    brandColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #0B6B6B.")
      .nullable(),
    aiEnabled: z.boolean(),
  })
  .partial();

export const setActiveOrganizationSchema = z.object({ organizationId: cuid });

export const updateMemberRoleSchema = z.object({ role: roleSchema });

export const createInvitationSchema = z.object({
  email: emailSchema,
  role: roleSchema,
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(20).max(200),
});

export const idParam = cuid;
