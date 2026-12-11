/**
 * Test-state reset for the browser tests (run before and after `npm run test:e2e`):
 * deletes tickets they opened and the demo accounts' sign-in counters (the
 * integration suites sign in as the same users; the limit is 10 per 15 minutes).
 *
 * A separate script because Playwright's loader can't import the generated
 * Prisma client; tsx can, as for the seed.
 */
import "dotenv/config";
import { createPrismaClient } from "../src/lib/db/create-client";

const E2E_TAG = "[e2e]";

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createPrismaClient(url);
  try {
    await db.ticket.deleteMany({ where: { subject: { startsWith: E2E_TAG } } });
    await db.rateLimitBucket.deleteMany({ where: { key: { startsWith: "login:", endsWith: ".test" } } });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
