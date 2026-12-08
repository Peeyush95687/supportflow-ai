/**
 * Text embeddings. Two providers behind one interface:
 *
 * - gemini: gemini-embedding-001 via the Gemini REST API, truncated to 768
 *   dimensions (it's a Matryoshka model) to match the vector(768) column.
 *   The docs require callers to re-normalize truncated vectors; we do.
 * - offline ("lexical"): a keyless bag-of-words embedding (feature hashing).
 *   It matches words, not meaning. It exists so the app, the tests and
 *   local demos run without an API key. Never the default.
 *
 * No `server-only` import: the seed script uses this module too. API keys are
 * passed in, never read here.
 */

import { AiProviderError, geminiError, postGemini } from "./gemini";

export const EMBEDDING_DIMENSIONS = 768;
const GEMINI_BATCH_SIZE = 50;

export type EmbeddingTask = "document" | "query";
export type EmbedInput = { text: string; title?: string };

export interface EmbeddingProvider {
  /** Stored with each document; vectors from different ids aren't comparable. */
  readonly id: string;
  embed(inputs: EmbedInput[], task: EmbeddingTask): Promise<number[][]>;
}

/** Embedding failures use the shared, display-safe AI error. */
export { AiProviderError as EmbeddingError } from "./gemini";

export type EmbeddingConfig = { provider: "gemini" | "offline"; apiKey?: string; model: string };

/** null when Gemini is selected but no key is configured. */
export function createEmbeddingProvider(config: EmbeddingConfig): EmbeddingProvider | null {
  if (config.provider === "offline") return lexicalProvider;
  if (!config.apiKey) return null;
  return geminiProvider(config.apiKey, config.model);
}

export function normalize(vector: number[]): number[] {
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((x) => x / norm);
}

/** pgvector's text input format: "[0.1,0.2,...]". */
export function toVectorLiteral(vector: number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new AiProviderError(`Expected ${EMBEDDING_DIMENSIONS} dimensions, got ${vector.length}.`);
  }
  return `[${vector.map((x) => (Number.isFinite(x) ? x : 0)).join(",")}]`;
}

/* ---------------------------------- Gemini ---------------------------------- */

function geminiProvider(apiKey: string, model: string): EmbeddingProvider {
  const path = `models/${encodeURIComponent(model)}:batchEmbedContents`;
  // Options go at the top level of each request. Verified against the live
  // API (Dec 2026): the `embedContentConfig` wrapper shown in newer docs is
  // accepted but silently ignored for this endpoint, returning full
  // 3072-dimension vectors. The dimension check below catches that kind of drift.
  const requestBody = (batch: EmbedInput[], task: EmbeddingTask) => ({
    requests: batch.map((input) => ({
      model: `models/${model}`,
      content: { parts: [{ text: input.text }] },
      taskType: task === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
      outputDimensionality: EMBEDDING_DIMENSIONS,
      ...(task === "document" && input.title ? { title: input.title } : {}),
    })),
  });

  async function call(batch: EmbedInput[], task: EmbeddingTask): Promise<number[][]> {
    const result = await postGemini(path, apiKey, requestBody(batch, task));
    if (!result.ok) throw geminiError(result.status, "GEMINI_EMBEDDING_MODEL");

    const data = result.data as { embeddings?: { values?: number[] }[] };
    const vectors = data.embeddings?.map((e) => e.values ?? []) ?? [];
    if (vectors.length !== batch.length) {
      throw new AiProviderError("Gemini returned the wrong number of embeddings.");
    }
    const wrong = vectors.find((v) => v.length !== EMBEDDING_DIMENSIONS);
    if (wrong) {
      throw new AiProviderError(
        `Gemini returned ${wrong.length}-dimension embeddings; the database expects ${EMBEDDING_DIMENSIONS}. Check GEMINI_EMBEDDING_MODEL.`,
      );
    }
    return vectors.map(normalize);
  }

  return {
    id: `gemini:${model}`,
    async embed(inputs, task) {
      const out: number[][] = [];
      for (let i = 0; i < inputs.length; i += GEMINI_BATCH_SIZE) {
        out.push(...(await call(inputs.slice(i, i + GEMINI_BATCH_SIZE), task)));
      }
      return out;
    },
  };
}

/* --------------------------------- Lexical ---------------------------------- */

const STOPWORDS = new Set(
  "a an and are as at be by can do does for from has have how i if in is it its my not of on or our so that the this to was we what when where which who why will with you your".split(" "),
);

/** Very small stemmer: enough that "refund", "refunds" and "refunded" share a bucket. */
function stem(word: string) {
  return word.replace(/(ing|ed|es|s)$/u, "") || word;
}

function fnv1a(text: string, seed = 0x811c9dc5) {
  let h = seed;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function lexicalEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w)).map(stem);
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  for (const [word, count] of counts) {
    const h = fnv1a(word);
    const sign = fnv1a(word, 0x9747b28c) & 1 ? 1 : -1;
    vector[h % EMBEDDING_DIMENSIONS] += sign * (1 + Math.log(count));
  }
  return normalize(vector);
}

const lexicalProvider: EmbeddingProvider = {
  id: "lexical:v1",
  async embed(inputs) {
    return inputs.map((i) => lexicalEmbedding(i.title ? `${i.title}\n${i.text}` : i.text));
  },
};
