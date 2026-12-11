import { test as setup } from "@playwright/test";
import { SESSIONS, signInAs } from "./helpers";

/** Signs each demo user in once and saves the session for the other tests. */
for (const [email, { home, file }] of Object.entries(SESSIONS)) {
  setup(`sign in as ${email}`, async ({ page }) => {
    await signInAs(page, email, home);
    await page.context().storageState({ path: file });
  });
}
