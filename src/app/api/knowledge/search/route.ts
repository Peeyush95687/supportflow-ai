import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { requireTenant } from "@/lib/tenant/context";
import { searchSchema } from "@/lib/validation/knowledge";
import { searchKnowledge } from "@/services/knowledge.service";

/** POST /api/knowledge/search: { query, limit? } → the chunks the AI would read for that question (staff). */
export const POST = apiHandler(async (request) => {
  const ctx = await requireTenant("knowledge:read");
  const { query, limit } = await parseJson(request, searchSchema);
  await enforceRateLimit(`knowledge-search:${ctx.userId}`, RATE_LIMITS.knowledgeSearch);
  return ok(await searchKnowledge(ctx.organizationId, query, limit));
});
