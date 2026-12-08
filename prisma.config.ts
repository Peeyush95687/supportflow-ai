import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrate, studio, db seed) uses the DIRECT, non-pooled
// connection: migrations need session-level features that PgBouncer's
// transaction pooling does not support. The app at runtime uses the pooled
// DATABASE_URL through the Neon driver adapter (see src/lib/db/prisma.ts).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"],
  },
});
