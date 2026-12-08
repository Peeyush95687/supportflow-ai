import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` throws outside a React Server environment; tests run in Node.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Integration tests make several round trips to a remote database per test.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // The persistent module cache intermittently served a stale copy of the
    // runner on this machine ("Cannot read properties of undefined (reading
    // 'config')" at the first describe, fixed by deleting node_modules/.vitest-cache).
    // The suite is small, so a cold transform each run costs little.
    fsModuleCache: false,
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
  },
});
