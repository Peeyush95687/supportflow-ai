import { z } from "zod";

export const documentId = z.string().min(1).max(64);

const title = z.string().trim().min(2, "Give it a title of at least 2 characters.").max(160, "Keep the title under 160 characters.");

/** Optional title on upload; the file name is used when it's blank. */
export const uploadMetaSchema = z.object({
  title: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), title.optional()),
});

/** An article written in the app (Markdown). */
export const articleSchema = z.object({
  title,
  body: z
    .string()
    .trim()
    .min(40, "Write at least a couple of sentences (40+ characters).")
    .max(200_000, "That's too long for one article. Split it up."),
});

export const searchSchema = z.object({
  query: z.string().trim().min(2, "Type a question to search for.").max(500),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export type ArticleInput = z.infer<typeof articleSchema>;
export type SearchInput = z.infer<typeof searchSchema>;
