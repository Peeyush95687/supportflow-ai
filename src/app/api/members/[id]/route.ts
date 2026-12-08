import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { idParam, updateMemberRoleSchema } from "@/lib/validation/organization";
import { changeMemberRole, removeMember } from "@/services/membership.service";

/** PATCH /api/members/:id — change a member's role. */
export const PATCH = apiHandler(async (request, { params }: RouteContext<"/api/members/[id]">) => {
  const ctx = await requireTenant();
  const id = idParam.parse((await params).id);
  const { role } = await parseJson(request, updateMemberRoleSchema);
  return ok(await changeMemberRole(ctx, id, role));
});

/** DELETE /api/members/:id — remove a member, or leave when it is your own membership. */
export const DELETE = apiHandler(async (_request, { params }: RouteContext<"/api/members/[id]">) => {
  const ctx = await requireTenant();
  const id = idParam.parse((await params).id);
  return ok(await removeMember(ctx, id));
});
