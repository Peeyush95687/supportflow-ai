import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { getSessionUser } from "@/lib/auth/session";
import { UnauthorizedError } from "@/lib/errors";
import { setActiveOrganizationCookie } from "@/lib/tenant/context";
import { createOrganizationSchema } from "@/lib/validation/organization";
import { createOrganization, listOrganizationsForUser } from "@/services/organization.service";

/** GET /api/organizations — workspaces the signed-in user belongs to, with their role. */
export const GET = apiHandler(async () => {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  return ok(await listOrganizationsForUser(user.id));
});

/** POST /api/organizations — create a workspace; the creator becomes OWNER and it becomes active. */
export const POST = apiHandler(async (request) => {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  const input = await parseJson(request, createOrganizationSchema);
  const organization = await createOrganization(user.id, input);
  await setActiveOrganizationCookie(organization.id);
  return ok(organization, { status: 201 });
});
