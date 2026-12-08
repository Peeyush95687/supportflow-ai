import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { documentId } from "@/lib/validation/knowledge";
import { deleteDocument, getDocument } from "@/services/knowledge.service";

type Ctx = RouteContext<"/api/knowledge/documents/[id]">;

/** GET /api/knowledge/documents/:id: the document and its chunks (staff). */
export const GET = apiHandler(async (_request, { params }: Ctx) => {
  const ctx = await requireTenant("knowledge:read");
  return ok(await getDocument(ctx, documentId.parse((await params).id)));
});

/** DELETE /api/knowledge/documents/:id: removes the document and its chunks (owners, admins). */
export const DELETE = apiHandler(async (_request, { params }: Ctx) => {
  const ctx = await requireTenant("knowledge:manage");
  await deleteDocument(ctx, documentId.parse((await params).id));
  return ok({ deleted: true });
});
