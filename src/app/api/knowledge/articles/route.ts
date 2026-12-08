import { after } from "next/server";
import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { requireTenant } from "@/lib/tenant/context";
import { articleSchema } from "@/lib/validation/knowledge";
import { createArticle, indexDocument } from "@/services/knowledge.service";

/** POST /api/knowledge/articles: { title, body } in Markdown. Indexed like an uploaded .md file. */
export const POST = apiHandler(async (request) => {
  const ctx = await requireTenant("knowledge:manage");
  const input = await parseJson(request, articleSchema);
  await enforceRateLimit(`knowledge-upload:${ctx.organizationId}`, RATE_LIMITS.knowledgeUpload);
  const document = await createArticle(ctx, input);
  after(() => indexDocument(ctx.organizationId, document.id));
  return ok(document, { status: 201 });
});
