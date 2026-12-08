/**
 * Embeds every knowledge document that isn't indexed with the current provider:
 *
 *   npm run knowledge:reindex
 *
 * Use it after adding GEMINI_API_KEY (or changing GEMINI_EMBEDDING_MODEL) to a
 * database that was seeded without one. Unlike `npm run db:seed`, it keeps
 * tickets, users and everything else. Chunks are reused as stored; only their
 * vectors are rewritten. Documents already READY with this provider are skipped.
 */
import "dotenv/config";
import { createEmbeddingProvider, toVectorLiteral } from "../src/lib/ai/embeddings";
import { createPrismaClient } from "../src/lib/db/create-client";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL (or DIRECT_URL) is not set");
const prisma = createPrismaClient(url);

async function main() {
  const provider = createEmbeddingProvider({
    provider: process.env.AI_PROVIDER === "offline" ? "offline" : "gemini",
    apiKey: process.env.GEMINI_API_KEY || undefined,
    model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
  });
  if (!provider) {
    console.log("GEMINI_API_KEY is not set in .env, so there is nothing to index with.");
    process.exitCode = 1;
    return;
  }

  const documents = await prisma.document.findMany({
    where: { NOT: { status: "READY", embeddingModel: provider.id } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      organization: { select: { name: true } },
      chunks: { orderBy: { index: "asc" }, select: { id: true, content: true, heading: true } },
    },
  });
  if (documents.length === 0) {
    console.log(`Every document is already indexed with ${provider.id}.`);
    return;
  }

  console.log(`Indexing ${documents.length} document(s) with ${provider.id}\n`);
  let failed = 0;
  for (const document of documents) {
    const label = `${document.organization.name} / ${document.title}`;
    if (document.chunks.length === 0) {
      console.log(`  - ${label}: no stored text; re-upload it from the Knowledge page`);
      failed++;
      continue;
    }
    try {
      const vectors = await provider.embed(
        document.chunks.map((c) => ({
          title: document.title,
          text: c.heading ? `${c.heading}\n\n${c.content}` : c.content,
        })),
        "document",
      );
      await prisma.$transaction([
        prisma.$executeRaw`
          UPDATE "DocumentChunk" AS c
          SET "embedding" = v.vec::vector
          FROM unnest(${document.chunks.map((c) => c.id)}::text[], ${vectors.map(toVectorLiteral)}::text[]) AS v(id, vec)
          WHERE c."id" = v.id`,
        prisma.document.update({
          where: { id: document.id },
          data: { status: "READY", error: null, embeddingModel: provider.id },
        }),
      ]);
      console.log(`  ✓ ${label} (${document.chunks.length} chunk${document.chunks.length === 1 ? "" : "s"})`);
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : "Indexing failed.";
      await prisma.document.update({ where: { id: document.id }, data: { status: "FAILED", error: message } });
      console.log(`  ✗ ${label}: ${message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
