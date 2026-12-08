import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getRequestMeta } from "@/lib/request-meta";

type Db = Prisma.TransactionClient;

export type AuditEntry = {
  organizationId: string | null;
  actorId: string | null;
  action: string; // "<entity>.<verb>", e.g. "member.role_changed"
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
};

/**
 * Records an audit entry. Pass the transaction client so the log row commits
 * or rolls back together with the change it describes.
 */
export async function recordAudit(db: Db, entry: AuditEntry): Promise<void> {
  const meta = await getRequestMeta().catch(() => ({ ipAddress: null, userAgent: null }));
  await db.auditLog.create({
    data: {
      organizationId: entry.organizationId,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
}
