import { expect, test, type Page } from "@playwright/test";
import { SESSIONS, collectErrors } from "./helpers";

/** Runs in both projects: desktop (1440px) and mobile (Pixel 7, 412px). */
async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the viewport").toBeLessThanOrEqual(0);
}

test("login page fits the screen without errors", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test.describe("staff pages", () => {
  test.use({ storageState: SESSIONS["owner@acme.test"].file });

  for (const path of ["/dashboard", "/tickets", "/knowledge", "/analytics", "/team", "/settings"]) {
    test(`${path} fits the screen without errors`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("link", { name: "Skip to content" })).toBeAttached();
      // Let streamed sections finish so hydration errors have a chance to surface.
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalOverflow(page);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("customer portal", () => {
  test.use({ storageState: SESSIONS["customer@acme.test"].file });

  test("fits the screen without errors", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
});
