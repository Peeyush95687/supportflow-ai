import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests for the main user journeys.
 *
 * They expect the seeded demo data and a server running with AI_PROVIDER=offline,
 * the same setup as the integration suite (see README → Running the tests):
 *
 *   AI_PROVIDER=offline npm run db:seed
 *   npm run build && AI_PROVIDER=offline npm start
 *   E2E_BASE_URL=http://localhost:3000 npm run test:e2e
 *
 * Without E2E_BASE_URL, Playwright starts `npm start` itself on port 3100
 * (after a build) in offline mode.
 */
const external = process.env.E2E_BASE_URL;
const baseURL = external ?? "http://localhost:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  // Tests share one database and the AI answers in the background: run them
  // one at a time so a slow cold database doesn't make them race each other.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // Signs each demo user in once; the other projects reuse the saved sessions
    // (signing in per test would hit the 10-per-15-minutes login limit).
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: /responsive\.spec\.ts/,
      dependencies: ["setup"],
    },
  ],
  webServer: external
    ? undefined
    : {
        command: "npm run start -- -p 3100",
        url: `${baseURL}/api/health`,
        reuseExistingServer: true,
        timeout: 120_000,
        env: { AI_PROVIDER: "offline", APP_URL: baseURL, AUTH_URL: baseURL },
      },
});
