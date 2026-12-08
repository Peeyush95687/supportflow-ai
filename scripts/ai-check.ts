/**
 * Checks the Gemini setup end to end, using the same code paths as the app:
 *
 *   npm run ai:check
 *
 * 1. Lists the models this API key can use (so a wrong GEMINI_CHAT_MODEL is obvious).
 * 2. Embeds a sentence with GEMINI_EMBEDDING_MODEL at 768 dimensions.
 * 3. Asks GEMINI_CHAT_MODEL a question it can answer from one passage, and one it can't.
 *
 * Never prints the key.
 */
import "dotenv/config";
import { createAnswerProvider } from "../src/lib/ai/answer";
import { EMBEDDING_DIMENSIONS, createEmbeddingProvider } from "../src/lib/ai/embeddings";
import { GEMINI_BASE_URL } from "../src/lib/ai/gemini";

const key = process.env.GEMINI_API_KEY ?? "";
const chatModel = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const ok = (s: string) => console.log(`  ✓ ${s}`);
const fail = (s: string) => {
  console.log(`  ✗ ${s}`);
  process.exitCode = 1;
};

async function main() {
  console.log("Gemini setup check\n");
  if (!key) {
    fail("GEMINI_API_KEY is not set in .env. Create one at https://aistudio.google.com/apikey");
    return;
  }
  ok(`GEMINI_API_KEY is set (${key.length} characters)`);

  // 1. Models available to this key.
  const res = await fetch(`${GEMINI_BASE_URL}/models?pageSize=200`, { headers: { "x-goog-api-key": key } });
  if (!res.ok) {
    fail(`Listing models failed (${res.status}). ${res.status === 400 || res.status === 403 ? "The key looks invalid." : ""}`);
    return;
  }
  const { models = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const ids = (method: string) =>
    models.filter((m) => m.supportedGenerationMethods?.includes(method)).map((m) => m.name.replace(/^models\//, ""));
  const chat = ids("generateContent");
  const embed = ids("embedContent").concat(ids("batchEmbedContents"));
  console.log(`\nChat models for this key (${chat.length}): ${chat.filter((m) => /flash|pro/.test(m)).slice(0, 12).join(", ")}${chat.length > 12 ? ", …" : ""}`);
  console.log(`Embedding models: ${[...new Set(embed)].join(", ") || "(none listed)"}\n`);
  if (chat.includes(chatModel)) ok(`GEMINI_CHAT_MODEL "${chatModel}" is available`);
  else fail(`GEMINI_CHAT_MODEL "${chatModel}" isn't in the list above. Set GEMINI_CHAT_MODEL in .env to one that is.`);
  if (embed.includes(embeddingModel)) ok(`GEMINI_EMBEDDING_MODEL "${embeddingModel}" is available`);
  else fail(`GEMINI_EMBEDDING_MODEL "${embeddingModel}" isn't in the list above.`);

  // 2. Embedding.
  try {
    const embedder = createEmbeddingProvider({ provider: "gemini", apiKey: key, model: embeddingModel })!;
    const [vector] = await embedder.embed([{ text: "How long do refunds take?" }], "query");
    const norm = Math.hypot(...vector);
    if (vector.length === EMBEDDING_DIMENSIONS && Math.abs(norm - 1) < 1e-3) ok(`Embedding works (${vector.length} dimensions, normalized)`);
    else fail(`Embedding returned ${vector.length} dimensions (norm ${norm.toFixed(3)})`);
  } catch (error) {
    fail(`Embedding failed: ${(error as Error).message}`);
  }

  // 3. Grounded answers.
  try {
    const answerer = createAnswerProvider({ provider: "gemini", apiKey: key, model: chatModel })!;
    const passages = [{ title: "Refunds", location: null, content: "Card refunds take 5 to 10 business days to appear on your statement." }];
    const answerable = await answerer.answer({ organizationName: "Acme Cloud", question: "How long does a refund take?", history: [], passages });
    if (answerable.kind === "answer") ok(`Answers from a passage: "${answerable.text.slice(0, 90)}${answerable.text.length > 90 ? "…" : ""}"`);
    else fail(`Expected an answer, got a handoff (${answerable.reason})`);

    const unanswerable = await answerer.answer({ organizationName: "Acme Cloud", question: "Do you have an office in Lisbon?", history: [], passages });
    if (unanswerable.kind === "handoff") ok(`Hands off when the passages don't cover it (${unanswerable.reason})`);
    else fail(`Answered something the passages don't cover: "${unanswerable.text.slice(0, 90)}"`);
  } catch (error) {
    fail(`Answering failed: ${(error as Error).message}`);
  }

  console.log(process.exitCode ? "\nSome checks failed. See above." : "\nAll good. Re-index documents from the Knowledge page (or run npm run db:seed for the demo).");
}

main();
