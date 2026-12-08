import { after } from "next/server";
import { apiHandler, assertSameOrigin, ok } from "@/lib/api/handler";
import { BadRequestError, ValidationError } from "@/lib/errors";
import { MAX_UPLOAD_BYTES } from "@/lib/knowledge/file-types";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { requireTenant } from "@/lib/tenant/context";
import { uploadMetaSchema } from "@/lib/validation/knowledge";
import { createDocumentFromFile, indexDocument, listDocuments } from "@/services/knowledge.service";

/** GET /api/knowledge/documents: this workspace's documents with indexing status (staff). */
export const GET = apiHandler(async () => {
  const ctx = await requireTenant("knowledge:read");
  return ok(await listDocuments(ctx));
});

/**
 * POST /api/knowledge/documents: multipart/form-data with `file` (PDF, .md, .txt
 * up to 4 MB) and optional `title`. Responds 201 with status PROCESSING; the
 * embedding happens after the response. Owners and admins only.
 */
export const POST = apiHandler(async (request) => {
  assertSameOrigin(request);
  const ctx = await requireTenant("knowledge:manage");

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    throw new ValidationError(`Files can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  }
  await enforceRateLimit(`knowledge-upload:${ctx.organizationId}`, RATE_LIMITS.knowledgeUpload);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new BadRequestError("Expected a multipart/form-data upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ValidationError("Choose a file to upload.");
  const { title } = uploadMetaSchema.parse({ title: form.get("title") ?? undefined });

  const document = await createDocumentFromFile(ctx, {
    fileName: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
    title,
  });
  after(() => indexDocument(ctx.organizationId, document.id));
  return ok(document, { status: 201 });
});
