import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { parseRange } from "@/lib/analytics/range";
import { getAnalytics } from "@/services/analytics.service";

/** GET /api/analytics?days=7|30|90 → volume, assistant resolution, response times, ratings, handoff reasons and knowledge gaps (staff). */
export const GET = apiHandler(async (request) => {
  const ctx = await requireTenant("analytics:read");
  const days = parseRange(new URL(request.url).searchParams.get("days"));
  return ok(await getAnalytics(ctx, days));
});
