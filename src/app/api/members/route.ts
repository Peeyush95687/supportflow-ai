import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { listMembers } from "@/services/membership.service";

/** GET /api/members — members of the active workspace (staff only). */
export const GET = apiHandler(async () => {
  const ctx = await requireTenant("member:read");
  return ok(await listMembers(ctx));
});
