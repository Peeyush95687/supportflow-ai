import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Builds a PrismaClient with the right driver adapter for the connection string.
 *
 * - Neon (`*.neon.tech`): the Neon serverless driver over WebSockets. Suited to
 *   Vercel functions, which are short-lived and cannot hold TCP pools open.
 * - Anything else (local Postgres): the standard `pg` driver.
 *
 * Kept free of `server-only` so scripts (seed, tests) can import it too.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  const { hostname } = new URL(connectionString);
  if (hostname.includes("ep-xxxx") || hostname.includes("REGION")) {
    throw new Error(
      "DATABASE_URL still contains the placeholder from .env.example. " +
        "Paste your real Neon connection strings into .env (see README → Create the Neon database).",
    );
  }
  const isNeon = hostname.endsWith(".neon.tech");
  const adapter = isNeon
    ? new PrismaNeon({ connectionString })
    : new PrismaPg({ connectionString });

  return new PrismaClient({
    adapter,
    // Prisma's defaults (2s to acquire a connection, 5s to finish) are tuned
    // for a database next door. A serverless Postgres in another region needs
    // a WebSocket handshake per new connection, so a burst of concurrent
    // transactions could fail with "Unable to start a transaction" while the
    // database itself was healthy.
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}
