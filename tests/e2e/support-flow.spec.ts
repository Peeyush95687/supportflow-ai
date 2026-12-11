import { expect, test, type Page } from "@playwright/test";
import { E2E_TAG, sessionFor } from "./helpers";

/**
 * Writes go to a remote serverless database; from a dev machine far from the
 * Neon region a server action round trip has taken up to ~20 s. The default
 * 15 s expect timeout made these tests flaky, so writes get more room.
 */
const WRITE = { timeout: 30_000 };

/** A ticket page, not /support/new. */
const TICKET_URL = /\/support\/(?!new$)[^/]+$/;

async function openTicket(page: Page, subject: string, body: string) {
  await page.goto("/support/new");
  await page.getByLabel("What do you need help with?").fill(subject);
  await page.getByLabel("Details").fill(body);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(TICKET_URL, WRITE);
  return page.url();
}

async function openInInbox(page: Page, subject: string) {
  await page.goto("/tickets");
  await page.getByRole("link", { name: subject }).click();
  await expect(page).toHaveURL(/\/tickets\/[^/]+$/);
}

/**
 * The core journey across two browsers: a customer asks a question, the AI
 * answers from the knowledge base with a source, an agent replies, and the
 * customer sees the reply.
 */
test("customer question → AI answer with source → agent reply → customer sees it", async ({ browser }) => {
  const subject = `${E2E_TAG} Card refund timing ${Date.now()}`;
  const customer = await sessionFor(browser, "customer@acme.test");
  const ticketUrl = await openTicket(
    customer.page,
    subject,
    "I cancelled my plan. How long do card refunds take to appear?",
  );

  // The assistant answers in the background; the page polls for updates.
  await expect(customer.page.getByText("Sources")).toBeVisible({ timeout: 45_000 });

  const agent = await sessionFor(browser, "agent@acme.test");
  await openInInbox(agent.page, subject);
  const reply = `Following up personally ${Date.now()}`;
  await agent.page.getByRole("textbox", { name: "Message" }).fill(reply);
  await agent.page.getByRole("button", { name: "Send reply" }).click();
  await expect(agent.page.getByText(reply)).toBeVisible(WRITE);

  await customer.page.goto(ticketUrl);
  await expect(customer.page.getByText(reply)).toBeVisible();

  expect(customer.errors).toEqual([]);
  expect(agent.errors).toEqual([]);
  await customer.context.close();
  await agent.context.close();
});

test("internal notes never reach the customer", async ({ browser }) => {
  const subject = `${E2E_TAG} Note visibility ${Date.now()}`;
  const question = "Do you accept seashells as payment?";
  const customer = await sessionFor(browser, "customer@acme.test");
  const ticketUrl = await openTicket(customer.page, subject, question);

  const agent = await sessionFor(browser, "agent@acme.test");
  await openInInbox(agent.page, subject);
  const note = `Internal only ${Date.now()}`;
  await agent.page.getByRole("radio", { name: "Internal note" }).click();
  await agent.page.getByRole("textbox", { name: "Internal note" }).fill(note);
  await agent.page.getByRole("button", { name: "Add note" }).click();
  await expect(agent.page.getByText(note)).toBeVisible(WRITE);

  await customer.page.goto(ticketUrl);
  await expect(customer.page.getByText(question)).toBeVisible();
  await expect(customer.page.getByText(note)).toHaveCount(0);

  await customer.context.close();
  await agent.context.close();
});

test("another workspace's ticket shows not-found and leaks nothing", async ({ browser }) => {
  const acme = await sessionFor(browser, "agent@acme.test");
  await acme.page.goto("/tickets");
  const link = acme.page.locator('a[href^="/tickets/"]').first();
  const href = await link.getAttribute("href");
  const subject = (await link.innerText()).trim();
  expect(href).toBeTruthy();
  await acme.context.close();

  // The page shell streams first (partial prerendering), so the status is 200;
  // what matters is that the ticket isn't rendered.
  const globex = await sessionFor(browser, "agent@globex.test");
  await globex.page.goto(href!);
  await expect(globex.page.getByText("This page could not be found")).toBeVisible();
  await expect(globex.page.getByText(subject)).toHaveCount(0);
  await globex.context.close();
});
