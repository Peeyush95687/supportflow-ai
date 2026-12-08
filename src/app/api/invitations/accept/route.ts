import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { getSessionUser } from "@/lib/auth/session";
import { UnauthorizedError } from "@/lib/errors";
import { setActiveOrganizationCookie } from "@/lib/tenant/context";
import { acceptInvitationSchema } from "@/lib/validation/organization";
import { acceptInvitation } from "@/services/invitation.service";

/** POST /api/invitations/accept — join a workspace with an invite token. */
export const POST = apiHandler(async (request) => {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  const { token } = await parseJson(request, acceptInvitationSchema);
  const result = await acceptInvitation(user, token);
  await setActiveOrganizationCookie(result.organizationId);
  return ok(result);
});
