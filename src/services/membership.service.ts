import "server-only";
import type { Role } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { can, canChangeRole, canManageMember } from "@/lib/auth/permissions";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { TenantContext } from "@/lib/tenant/context";
import { recordAudit } from "./audit.service";

export async function listMembers(ctx: TenantContext) {
  if (!can(ctx.role, "member:read")) throw new ForbiddenError();
  return prisma.membership.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
}

/**
 * Loads a membership *inside the caller's tenant*. A membership ID from
 * another organization is indistinguishable from a nonexistent one.
 */
async function findTenantMembership(db: Prisma.TransactionClient, ctx: TenantContext, membershipId: string) {
  const membership = await db.membership.findFirst({
    where: { id: membershipId, organizationId: ctx.organizationId },
    select: { id: true, role: true, userId: true },
  });
  if (!membership) throw new NotFoundError("Member");
  return membership;
}

/**
 * Serialises owner-affecting changes per organization by locking the org row,
 * so two concurrent requests can't each demote "the other" last owner.
 */
async function lockOrganization(db: Prisma.TransactionClient, organizationId: string) {
  await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
}

async function assertNotLastOwner(db: Prisma.TransactionClient, organizationId: string) {
  const owners = await db.membership.count({ where: { organizationId, role: "OWNER" } });
  if (owners <= 1) {
    throw new ConflictError("A workspace needs at least one owner. Make someone else an owner first.");
  }
}

export async function changeMemberRole(ctx: TenantContext, membershipId: string, role: Role) {
  if (!can(ctx.role, "member:update")) throw new ForbiddenError();

  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, ctx.organizationId);
    const target = await findTenantMembership(tx, ctx, membershipId);

    if (target.userId === ctx.userId) throw new ForbiddenError("You can't change your own role.");
    if (!canChangeRole(ctx.role, target.role, role)) {
      throw new ForbiddenError("Your role can't make this change.");
    }
    if (target.role === role) return target;
    if (target.role === "OWNER") await assertNotLastOwner(tx, ctx.organizationId);

    const updated = await tx.membership.update({
      where: { id: target.id },
      data: { role },
      select: { id: true, role: true, userId: true },
    });
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "member.role_changed",
      entityType: "Membership",
      entityId: target.id,
      metadata: { userId: target.userId, from: target.role, to: role },
    });
    return updated;
  });
}

/**
 * Removes a member. Anyone may remove themselves (leave), except the last
 * owner. Removing someone else needs member:remove and seniority over them.
 * Their open tickets are unassigned so nothing is stranded.
 */
export async function removeMember(ctx: TenantContext, membershipId: string) {
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, ctx.organizationId);
    const target = await findTenantMembership(tx, ctx, membershipId);
    const isSelf = target.userId === ctx.userId;

    if (!isSelf) {
      if (!can(ctx.role, "member:remove") || !canManageMember(ctx.role, target.role)) {
        throw new ForbiddenError("Your role can't remove this member.");
      }
    }
    if (target.role === "OWNER") await assertNotLastOwner(tx, ctx.organizationId);

    await tx.ticket.updateMany({
      where: { organizationId: ctx.organizationId, assigneeId: target.userId },
      data: { assigneeId: null },
    });
    await tx.membership.delete({ where: { id: target.id } });
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: isSelf ? "member.left" : "member.removed",
      entityType: "Membership",
      entityId: target.id,
      metadata: { userId: target.userId, role: target.role },
    });
    return { id: target.id, left: isSelf };
  });
}
