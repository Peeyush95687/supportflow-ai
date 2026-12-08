import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";
import { assignableRoles, can } from "@/lib/auth/permissions";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import type { SessionUser } from "@/lib/auth/session";
import type { TenantContext } from "@/lib/tenant/context";
import { recordAudit } from "./audit.service";

const INVITE_TTL_DAYS = 7;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Creates an invitation and returns the one-time link. Only the token's hash
 * is stored. There is no email provider on the free tier, so the inviter
 * copies the link and sends it themselves.
 */
export async function createInvitation(ctx: TenantContext, email: string, role: Role) {
  if (!can(ctx.role, "member:invite")) throw new ForbiddenError();
  if (!assignableRoles(ctx.role).includes(role)) {
    throw new ForbiddenError("Your role can't invite people with that role.");
  }
  await enforceRateLimit(`invite:${ctx.organizationId}`, RATE_LIMITS.invite);

  const alreadyMember = await prisma.membership.findFirst({
    where: { organizationId: ctx.organizationId, user: { email } },
    select: { id: true },
  });
  if (alreadyMember) throw new ConflictError("That person is already a member of this workspace.");

  const token = randomBytes(32).toString("base64url");

  const invitation = await prisma.$transaction(async (tx) => {
    // One live invite per email: re-inviting replaces the previous link.
    await tx.invitation.updateMany({
      where: { organizationId: ctx.organizationId, email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const created = await tx.invitation.create({
      data: {
        organizationId: ctx.organizationId,
        email,
        role,
        tokenHash: hashToken(token),
        invitedById: ctx.userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
      },
      select: { id: true, email: true, role: true, expiresAt: true },
    });
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "invitation.created",
      entityType: "Invitation",
      entityId: created.id,
      metadata: { email, role },
    });
    return created;
  });

  return { invitation, inviteUrl: `${env.APP_URL}/invite/${token}` };
}

export async function listPendingInvitations(ctx: TenantContext) {
  if (!can(ctx.role, "member:invite")) throw new ForbiddenError();
  return prisma.invitation.findMany({
    where: {
      organizationId: ctx.organizationId,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, email: true, role: true, expiresAt: true, createdAt: true,
      invitedBy: { select: { name: true } },
    },
  });
}

export async function revokeInvitation(ctx: TenantContext, invitationId: string) {
  if (!can(ctx.role, "member:invite")) throw new ForbiddenError();
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.invitation.updateMany({
      where: { id: invitationId, organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new NotFoundError("Invitation");
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "invitation.revoked",
      entityType: "Invitation",
      entityId: invitationId,
    });
  });
}

export type InvitationPreview =
  | { status: "valid"; organizationName: string; role: Role; email: string }
  | { status: "invalid" | "expired" | "used" };

/** What the invite page shows before the user accepts. Reveals nothing for bad tokens. */
export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true,
      organization: { select: { name: true } },
    },
  });
  if (!invitation || invitation.revokedAt) return { status: "invalid" };
  if (invitation.acceptedAt) return { status: "used" };
  if (invitation.expiresAt < new Date()) return { status: "expired" };
  return {
    status: "valid",
    organizationName: invitation.organization.name,
    role: invitation.role,
    email: invitation.email,
  };
}

/**
 * Accepts an invitation for the signed-in user. The account email must match
 * the invited email, so a forwarded or leaked link can't be used by someone
 * else. The conditional update makes a token single-use even under races.
 */
export async function acceptInvitation(user: SessionUser, token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true, email: true, role: true, organizationId: true, invitedById: true,
      expiresAt: true, acceptedAt: true, revokedAt: true,
    },
  });
  if (!invitation || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt < new Date()) {
    throw new NotFoundError("Invitation");
  }
  if (invitation.email !== user.email.toLowerCase()) {
    throw new ForbiddenError(`This invitation was sent to ${invitation.email}. Sign in with that email to accept it.`);
  }

  return prisma.$transaction(async (tx) => {
    const { count } = await tx.invitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: new Date() },
    });
    if (count === 0) throw new NotFoundError("Invitation");

    const existing = await tx.membership.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId: invitation.organizationId } },
      select: { role: true },
    });
    const role = existing?.role ?? invitation.role;
    if (!existing) {
      await tx.membership.create({
        data: { userId: user.id, organizationId: invitation.organizationId, role: invitation.role },
      });
    }

    if (invitation.invitedById) {
      await tx.notification.create({
        data: {
          organizationId: invitation.organizationId,
          userId: invitation.invitedById,
          type: "INVITATION_ACCEPTED",
          title: `${user.name} joined the workspace`,
          link: "/team",
        },
      });
    }
    await recordAudit(tx, {
      organizationId: invitation.organizationId,
      actorId: user.id,
      action: "invitation.accepted",
      entityType: "Invitation",
      entityId: invitation.id,
      metadata: { role },
    });
    return { organizationId: invitation.organizationId, role };
  });
}
