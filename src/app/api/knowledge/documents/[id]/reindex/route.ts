import { after } from "next/server";
import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { documentId } from "@/lib/validation/knowledge";
import { indexDocument, reindexDocument } from "@/services/knowledge.service";

/** POST /api/knowledge/documents/:id/reindex: retry a failed document or re-embed with the current model. */
export const POST = apiHandler(async (_request, { params }: RouteContext<"/api/knowledge/documents/[id]/reindex">) => {
  const ctx = await requireTenant("knowledge:manage");
  const job = await reindexDocument(ctx, documentId.parse((await params).id));
  after(() => indexDocument(job.organizationId, job.documentId));
  return ok({ status: "PROCESSING" }, { status: 202 });
});
