import "server-only";
import { prisma } from "@/lib/db/prisma";
import { RateLimitError } from "@/lib/errors";

export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  login: { limit: 10, windowSeconds: 15 * 60 },
  signup: { limit: 5, windowSeconds: 60 * 60 },
  invite: { limit: 30, windowSeconds: 60 * 60 },
  aiAnswer: { limit: 20, windowSeconds: 60 },
  knowledgeUpload: { limit: 30, windowSeconds: 60 * 60 },
  knowledgeSearch: { limit: 30, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Fixed-window counter in Postgres: one atomic upsert per check, no Redis.
 * The window resets when the stored windowStart is older than the window.
 * Throws RateLimitError when the caller is over the limit.
 */
export async function enforceRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  const rows = await prisma.$queryRaw<{ count: number; windowStart: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count", "updatedAt")
    VALUES (${key}, now(), 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "RateLimitBucket"."windowStart" < now() - make_interval(secs => ${rule.windowSeconds})
        THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "windowStart" = CASE
        WHEN "RateLimitBucket"."windowStart" < now() - make_interval(secs => ${rule.windowSeconds})
        THEN now() ELSE "RateLimitBucket"."windowStart" END,
      "updatedAt" = now()
    RETURNING "count", "windowStart"`;

  const { count, windowStart } = rows[0];
  if (count > rule.limit) {
    const resetsAt = windowStart.getTime() + rule.windowSeconds * 1000;
    throw new RateLimitError(Math.max(1, Math.ceil((resetsAt - Date.now()) / 1000)));
  }
}
