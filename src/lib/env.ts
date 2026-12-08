import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once at startup. Importing this module from a
 * client component fails the build (`server-only`), so secrets cannot be
 * bundled into browser JavaScript by accident.
 */
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  // Pooled Neon URL (host contains "-pooler") for runtime queries.
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Direct URL for the Prisma CLI (migrations). Not read at runtime.
  DIRECT_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),

  // Auth.js signs session JWTs with this (32+ random bytes, base64).
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),

  // Without it (and with AI_PROVIDER=gemini) indexing and AI answers are off:
  // documents wait for a retry and every ticket goes straight to the team.
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_CHAT_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  // "offline" swaps Gemini for keyless stand-ins (word-matching search, quoted
  // answers) so tests and demos run without an API key. Production uses "gemini".
  AI_PROVIDER: z.enum(["gemini", "offline"]).default("gemini"),
  // Passages scoring below this cosine similarity are ignored. Unset = per-provider default.
  AI_MIN_RELEVANCE: z.coerce.number().min(0).max(1).optional(),

  APP_URL: z.url().default("http://localhost:3000"),
});

// `KEY=""` (an unfilled line copied from .env.example) means "not set",
// so optional keys fall back to their defaults instead of failing validation.
const raw = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ""),
);

const parsed = schema.safeParse(raw);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
    .join("\n");
  throw new Error(
    `Invalid environment variables:\n${issues}\n\nCopy .env.example to .env and fill it in.`,
  );
}

export const env = parsed.data;
