import "server-only";
import { env } from "@/lib/env";
import { createAnswerProvider, type AnswerProvider } from "./answer";
import { createEmbeddingProvider, type EmbeddingProvider } from "./embeddings";

let embeddings: EmbeddingProvider | null | undefined;
let answers: AnswerProvider | null | undefined;

/** The configured embedding provider, or null when Gemini has no API key yet. */
export function embeddingProvider(): EmbeddingProvider | null {
  if (embeddings === undefined) {
    embeddings = createEmbeddingProvider({
      provider: env.AI_PROVIDER,
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_EMBEDDING_MODEL,
    });
  }
  return embeddings;
}

/** The configured answer provider, or null when Gemini has no API key yet. */
export function answerProvider(): AnswerProvider | null {
  if (answers === undefined) {
    answers = createAnswerProvider({ provider: env.AI_PROVIDER, apiKey: env.GEMINI_API_KEY, model: env.GEMINI_CHAT_MODEL });
  }
  return answers;
}

/**
 * Passages below this cosine similarity aren't shown to the model. Word
 * matching (offline) scores far lower than semantic embeddings, hence two
 * defaults. The model is a second gate: it must still say the passages answer.
 */
export function minRelevance(): number {
  return env.AI_MIN_RELEVANCE ?? (env.AI_PROVIDER === "offline" ? 0.15 : 0.5);
}

export type EmbeddingSetup =
  | { state: "ready"; providerId: string; offline: boolean }
  | { state: "missing-key" };

/** For the UI: is indexing possible, and with what. Never exposes the key. */
export function embeddingSetup(): EmbeddingSetup {
  const provider = embeddingProvider();
  if (!provider) return { state: "missing-key" };
  return { state: "ready", providerId: provider.id, offline: env.AI_PROVIDER === "offline" };
}

/** True when both halves of the assistant (search and answers) can run. */
export function aiAvailable(): boolean {
  return embeddingProvider() !== null && answerProvider() !== null;
}
