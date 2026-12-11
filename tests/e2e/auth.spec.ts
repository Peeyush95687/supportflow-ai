import { expect, test } from "@playwright/test";
import { collectErrors, signIn, signInAs } from "./helpers";

test.describe("authentication", () => {
  test("protected pages send signed-out visitors to sign in", async ({ page }) => {
    await page.goto("/tickets");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("a wrong password shows an error and stays on the login page", async ({ page }) => {
    await signIn(page, "agent@acme.test", "not-the-password");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("staff land on the dashboard, can sign out, and are then locked out", async ({ page }) => {
    const errors = collectErrors(page);
    await signInAs(page, "agent@acme.test", "/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    expect(errors).toEqual([]);
  });

  test("customers land on their support portal, not the dashboard", async ({ page }) => {
    await signInAs(page, "customer@acme.test", "/support");
    await page.goto("/dashboard");
    await expect(page).not.toHaveURL(/\/dashboard/);
  });
});
