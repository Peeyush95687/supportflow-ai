import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { getSessionUser } from "@/lib/auth/session";
import { UnauthorizedError } from "@/lib/errors";
import { setActiveOrganizationCookie } from "@/lib/tenant/context";
import { setActiveOrganizationSchema } from "@/lib/validation/organization";
import { assertMembership } from "@/services/organization.service";

/** PUT /api/organizations/active — switch workspace. Membership is verified first. */
export const PUT = apiHandler(async (request) => {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  const { organizationId } = await parseJson(request, setActiveOrganizationSchema);
  const { role } = await assertMembership(user.id, organizationId);
  await setActiveOrganizationCookie(organizationId);
  return ok({ organizationId, role });
});
