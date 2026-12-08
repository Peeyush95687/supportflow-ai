import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { createInvitationSchema } from "@/lib/validation/organization";
import { createInvitation, listPendingInvitations } from "@/services/invitation.service";

/** GET /api/invitations — pending invitations for the active workspace. */
export const GET = apiHandler(async () => {
  const ctx = await requireTenant("member:invite");
  return ok(await listPendingInvitations(ctx));
});

/** POST /api/invitations — invite by email; returns a one-time link to share. */
export const POST = apiHandler(async (request) => {
  const ctx = await requireTenant("member:invite");
  const { email, role } = await parseJson(request, createInvitationSchema);
  return ok(await createInvitation(ctx, email, role), { status: 201 });
});
