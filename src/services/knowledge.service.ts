import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { embeddingProvider } from "@/lib/ai";
import { EmbeddingError, toVectorLiteral } from "@/lib/ai/embeddings";
import { prisma } from "@/lib/db/prisma";
import { ConflictError, NotFoundError, ServiceUnavailableError, ValidationError } from "@/lib/errors";
import { chunkDocument } from "@/lib/knowledge/chunker";
import { extractSections } from "@/lib/knowledge/extract";
import { MAX_CHUNKS_PER_DOCUMENT, MIME_TYPES, detectFileKind, type FileKind } from "@/lib/knowledge/file-types";
import type { TenantContext } from "@/lib/tenant/context";
import type { ArticleInput } from "@/lib/validation/knowledge";
import { recordAudit } from "./audit.service";

/**
 * Knowledge base: upload → extract → chunk (in the request) → embed (after the
 * response, via next/server `after`) → search.
 *
 * Original files aren't kept: only the extracted chunks, which is all
 * retrieval needs and keeps the free tier free of blob storage.
 * Every query is scoped by organizationId, including the raw vector SQL.
 */

/** A PROCESSING document untouched for this long is assumed stuck (e.g. the server restarted mid-index). */
export const STALE_PROCESSING_MS = 5 * 60 * 1000;
const NO_KEY_MESSAGE = "Not indexed yet: add GEMINI_API_KEY to the server's environment, then retry.";

/* ---------------------------------- Queries --------------------------------- */

/** Adds `indexing` (actively being embedded) and `stuck` (PROCESSING too long; offer a retry). */
function withProgress<T extends { status: string; updatedAt: Date }>(doc: T, now = Date.now()) {
  const processing = doc.status === "PROCESSING";
  const stuck = processing && now - doc.updatedAt.getTime() >= STALE_PROCESSING_MS;
  return { ...doc, indexing: processing && !stuck, stuck };
}

export async function listDocuments(ctx: TenantContext) {
  const documents = await prisma.document.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, title: true, fileName: true, mimeType: true, sizeBytes: true, status: true, error: true,
      chunkCount: true, embeddingModel: true, createdAt: true, updatedAt: true,
      uploadedBy: { select: { name: true } },
    },
  });
  return documents.map((d) => withProgress(d));
}

export async function getDocument(ctx: TenantContext, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, organizationId: ctx.organizationId },
    select: {
      id: true, title: true, fileName: true, mimeType: true, sizeBytes: true, status: true, error: true,
      chunkCount: true, embeddingModel: true, createdAt: true, updatedAt: true,
      uploadedBy: { select: { name: true } },
      chunks: {
        orderBy: { index: "asc" },
        select: { id: true, index: true, heading: true, pageNumber: true, content: true, tokenEstimate: true },
      },
    },
  });
  if (!document) throw new NotFoundError("Document");
  return withProgress(document);
}

export type KnowledgeDocument = Awaited<ReturnType<typeof listDocuments>>[number];
export type KnowledgeDocumentDetail = Awaited<ReturnType<typeof getDocument>>;

export type SearchHit = {
  chunkId: string;
  documentId: string;
  title: string;
  heading: string | null;
  pageNumber: number | null;
  content: string;
  /** Cosine similarity, 1 = identical direction. */
  score: number;
};

/**
 * Nearest chunks to `query` within one organization. Takes an organization ID
 * rather than a TenantContext so the public widget (Phase 5) can call it for
 * the workspace it's embedded in. Callers must have resolved that ID themselves.
 *
 * Exact scan (no ANN index): filtered per tenant it's fast at free-tier sizes,
 * and an HNSW index would need post-filtering that can drop a tenant's results.
 */
export async function searchKnowledge(organizationId: string, query: string, limit = 5): Promise<SearchHit[]> {
  const provider = embeddingProvider();
  if (!provider) throw new ServiceUnavailableError("Search needs GEMINI_API_KEY on the server.");

  let vector: number[];
  try {
    [vector] = await provider.embed([{ text: query }], "query");
  } catch (error) {
    if (error instanceof EmbeddingError) throw new ServiceUnavailableError(error.message);
    throw error;
  }

  const rows = await prisma.$queryRaw<(Omit<SearchHit, "score"> & { score: number })[]>`
    SELECT c."id" AS "chunkId", c."documentId", d."title", c."heading", c."pageNumber", c."content",
           (1 - (c."embedding" <=> ${toVectorLiteral(vector)}::vector))::float8 AS "score"
    FROM "DocumentChunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    WHERE c."organizationId" = ${organizationId}
      AND d."organizationId" = ${organizationId}
      AND d."status" = 'READY'
      AND d."embeddingModel" = ${provider.id}
      AND c."embedding" IS NOT NULL
    ORDER BY c."embedding" <=> ${toVectorLiteral(vector)}::vector
    LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, score: Number(r.score) }));
}

/* --------------------------------- Commands --------------------------------- */

/** Validates, extracts and chunks a file, then stores it as PROCESSING. Call `indexDocument` next. */
export async function createDocumentFromFile(
  ctx: TenantContext,
  input: { fileName: string; bytes: Uint8Array; title?: string },
) {
  const detected = detectFileKind(input.fileName, input.bytes);
  if (!detected.ok) throw new ValidationError(detected.reason);
  return storeDocument(ctx, {
    kind: detected.kind,
    bytes: input.bytes,
    fileName: input.fileName.slice(0, 200),
    title: input.title ?? titleFromFileName(input.fileName),
  });
}

/** An article written in the app is stored like an uploaded Markdown file. */
export async function createArticle(ctx: TenantContext, input: ArticleInput) {
  const bytes = new TextEncoder().encode(`# ${input.title}\n\n${input.body}\n`);
  return storeDocument(ctx, { kind: "markdown", bytes, fileName: `${slug(input.title)}.md`, title: input.title });
}

async function storeDocument(
  ctx: TenantContext,
  input: { kind: FileKind; bytes: Uint8Array; fileName: string; title: string },
) {
  const contentHash = createHash("sha256").update(input.bytes).digest("hex");
  const duplicate = await prisma.document.findUnique({
    where: { organizationId_contentHash: { organizationId: ctx.organizationId, contentHash } },
    select: { title: true },
  });
  if (duplicate) throw new ConflictError(`This file is already in the knowledge base as "${duplicate.title}".`);

  const chunks = chunkDocument(await extractSections(input.kind, input.bytes), input.kind);
  if (chunks.length === 0) throw new ValidationError("That file has no text to index.");
  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    throw new ValidationError("That file is too long to index in one go. Split it into smaller files.");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const document = await tx.document.create({
        data: {
          organizationId: ctx.organizationId,
          title: input.title,
          fileName: input.fileName,
          mimeType: MIME_TYPES[input.kind],
          sizeBytes: input.bytes.byteLength,
          contentHash,
          status: "PROCESSING",
          chunkCount: chunks.length,
          uploadedById: ctx.userId,
        },
        select: { id: true, title: true, status: true, chunkCount: true },
      });
      await tx.documentChunk.createMany({
        data: chunks.map((c) => ({
          organizationId: ctx.organizationId,
          documentId: document.id,
          index: c.index,
          content: c.content,
          heading: c.heading,
          pageNumber: c.pageNumber,
          tokenEstimate: c.tokenEstimate,
        })),
      });
      await recordAudit(tx, {
        organizationId: ctx.organizationId,
        actorId: ctx.userId,
        action: "document.uploaded",
        entityType: "Document",
        entityId: document.id,
        metadata: { title: input.title, chunks: chunks.length, bytes: input.bytes.byteLength },
      });
      return document;
    });
  } catch (error) {
    // Two identical uploads racing past the duplicate check.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("This file is already in the knowledge base.");
    }
    throw error;
  }
}

/**
 * Embeds every chunk that has no vector yet, then marks the document READY.
 * Runs after the response (no user waiting), so it never throws: failures are
 * recorded on the document for the UI to show, with a Retry button.
 */
export async function indexDocument(organizationId: string, documentId: string): Promise<void> {
  const provider = embeddingProvider();
  try {
    if (!provider) throw new EmbeddingError(NO_KEY_MESSAGE);
    const document = await prisma.document.findFirst({
      where: { id: documentId, organizationId },
      select: { title: true },
    });
    if (!document) return; // deleted meanwhile

    const pending = await prisma.$queryRaw<{ id: string; content: string; heading: string | null }[]>`
      SELECT "id", "content", "heading" FROM "DocumentChunk"
      WHERE "documentId" = ${documentId} AND "organizationId" = ${organizationId} AND "embedding" IS NULL
      ORDER BY "index"`;

    for (let i = 0; i < pending.length; i += 50) {
      const batch = pending.slice(i, i + 50);
      const vectors = await provider.embed(
        batch.map((c) => ({ title: document.title, text: c.heading ? `${c.heading}\n\n${c.content}` : c.content })),
        "document",
      );
      await prisma.$executeRaw`
        UPDATE "DocumentChunk" AS c SET "embedding" = v.e::vector
        FROM unnest(${batch.map((c) => c.id)}::text[], ${vectors.map(toVectorLiteral)}::text[]) AS v(id, e)
        WHERE c."id" = v.id AND c."organizationId" = ${organizationId}`;
    }

    await prisma.document.updateMany({
      where: { id: documentId, organizationId },
      data: { status: "READY", error: null, embeddingModel: provider.id },
    });
  } catch (error) {
    const message = error instanceof EmbeddingError ? error.message : "Indexing failed unexpectedly. Retry, and check the server logs if it keeps failing.";
    if (!(error instanceof EmbeddingError)) console.error("[knowledge] indexing failed", documentId, error);
    await prisma.document
      .updateMany({ where: { id: documentId, organizationId }, data: { status: "FAILED", error: message } })
      .catch((e) => console.error("[knowledge] couldn't record failure", documentId, e));
  }
}

/**
 * Queues a document for (re)indexing. Clears existing vectors when they came
 * from a different model, so a model change re-embeds everything.
 * Returns the IDs the caller should pass to `indexDocument` after responding.
 */
export async function reindexDocument(ctx: TenantContext, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, organizationId: ctx.organizationId },
    select: { id: true, status: true, updatedAt: true, embeddingModel: true },
  });
  if (!document) throw new NotFoundError("Document");

  const fresh = Date.now() - document.updatedAt.getTime() < STALE_PROCESSING_MS;
  if (document.status === "PROCESSING" && fresh) throw new ConflictError("This document is already being indexed.");

  const provider = embeddingProvider();
  if (!provider) throw new ServiceUnavailableError("Indexing needs GEMINI_API_KEY on the server.");

  await prisma.$transaction(async (tx) => {
    // Compare-and-set so two clicks can't both start indexing.
    const claimed = await tx.document.updateMany({
      where: { id: documentId, organizationId: ctx.organizationId, updatedAt: document.updatedAt },
      data: { status: "PROCESSING", error: null },
    });
    if (claimed.count === 0) throw new ConflictError("This document is already being indexed.");
    if (document.embeddingModel && document.embeddingModel !== provider.id) {
      await tx.$executeRaw`UPDATE "DocumentChunk" SET "embedding" = NULL
        WHERE "documentId" = ${documentId} AND "organizationId" = ${ctx.organizationId}`;
    }
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "document.reindexed",
      entityType: "Document",
      entityId: documentId,
    });
  });
  return { organizationId: ctx.organizationId, documentId };
}

export async function deleteDocument(ctx: TenantContext, documentId: string) {
  await prisma.$transaction(async (tx) => {
    const document = await tx.document.findFirst({
      where: { id: documentId, organizationId: ctx.organizationId },
      select: { id: true, title: true },
    });
    if (!document) throw new NotFoundError("Document");
    await tx.document.delete({ where: { id: document.id } }); // chunks cascade
    await recordAudit(tx, {
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "document.deleted",
      entityType: "Document",
      entityId: document.id,
      metadata: { title: document.title },
    });
  });
}

/* ---------------------------------- Helpers --------------------------------- */

function titleFromFileName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  const title = base.charAt(0).toUpperCase() + base.slice(1);
  return (title || "Untitled document").slice(0, 160);
}

function slug(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "article";
}

export { NO_KEY_MESSAGE };
