import { expect, type Browser, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "Demo@12345";
/** Every ticket a browser test opens starts with this, so teardown can find it. */
export const E2E_TAG = "[e2e]";

type Home = "/dashboard" | "/support";

/** Saved sessions, written once per run by auth.setup.ts. */
export const SESSIONS: Record<string, { home: Home; file: string }> = {
  "owner@acme.test": { home: "/dashboard", file: "playwright/.auth/acme-owner.json" },
  "agent@acme.test": { home: "/dashboard", file: "playwright/.auth/acme-agent.json" },
  "customer@acme.test": { home: "/support", file: "playwright/.auth/acme-customer.json" },
  "agent@globex.test": { home: "/dashboard", file: "playwright/.auth/globex-agent.json" },
};

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signInAs(page: Page, email: string, home: Home) {
  await signIn(page, email);
  await expect(page).toHaveURL(new RegExp(`${home}$`));
}

/** A fresh browser context already signed in as a demo user. */
export async function sessionFor(browser: Browser, email: keyof typeof SESSIONS) {
  const context = await browser.newContext({ storageState: SESSIONS[email].file });
  const page = await context.newPage();
  return { context, page, errors: collectErrors(page) };
}

/** Collects uncaught page errors and console errors so a test can assert there were none. */
export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}
