import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { NotFoundError } from "@/lib/errors";
import type { TenantContext } from "@/lib/tenant/context";
import { can } from "@/lib/auth/permissions";
import { ForbiddenError } from "@/lib/errors";
import type {
  createOrganizationSchema,
  updateOrganizationSchema,
} from "@/lib/validation/organization";
import { recordAudit } from "./audit.service";

export function slugify(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "workspace";
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  const taken = await prisma.organization.findUnique({ where: { slug: base }, select: { id: true } });
  return taken ? `${base}-${randomBytes(3).toString("hex")}` : base;
}

/** Creates a workspace and makes the creator its OWNER, atomically. */
export async function createOrganization(
  userId: string,
  input: z.infer<typeof createOrganizationSchema>,
) {
  const slug = await uniqueSlug(input.name);

  return prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: { name: input.name, slug },
      select: { id: true, name: true, slug: true },
    });
    await tx.membership.create({
      data: { userId, organizationId: organization.id, role: "OWNER" },
    });
    await recordAudit(tx, {
      organizationId: organization.id,
      actorId: userId,
      action: "organization.created",
      entityType: "Organization",
      entityId: organization.id,
    });
    return organization;
  });
}

export async function listOrganizationsForUser(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      organization: { select: { id: true, name: true, slug: true, brandColor: true } },
    },
  });
  return memberships.map((m) => ({ ...m.organization, role: m.role }));
}

/** Verifies membership before the caller is allowed to make it the active workspace. */
export async function assertMembership(userId: string, organizationId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { role: true },
  });
  // 404, not 403: don't confirm that a workspace the user can't see exists.
  if (!membership) throw new NotFoundError("Workspace");
  return membership;
}

export async function getOrganizationSettings(ctx: TenantContext) {
  return prisma.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
    select: {
      id: true, name: true, slug: true, supportEmail: true,
      brandColor: true, aiEnabled: true, createdAt: true,
    },
  });
}

export async function updateOrganization(
  ctx: TenantContext,
  input: z.infer<typeof updateOrganizationSchema>,
) {
  if (!can(ctx.role, "org:update")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    const updated = await tx.organization.update({
      where: { id: ctx.organizationId },
      data: input,
      select: { id: true, name: true, supportEmail: true, brandColor: true, aiEnabled: true },
    });
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "organization.updated",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: { fields: Object.keys(input) },
    });
    return updated;
  });
}
