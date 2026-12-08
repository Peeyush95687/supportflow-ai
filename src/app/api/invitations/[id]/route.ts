import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { idParam } from "@/lib/validation/organization";
import { revokeInvitation } from "@/services/invitation.service";

/** DELETE /api/invitations/:id — revoke a pending invitation. */
export const DELETE = apiHandler(async (_request, { params }: RouteContext<"/api/invitations/[id]">) => {
  const ctx = await requireTenant("member:invite");
  await revokeInvitation(ctx, idParam.parse((await params).id));
  return ok({ revoked: true });
});
