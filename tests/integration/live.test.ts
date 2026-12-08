/**
 * Phase 6 security and behaviour: analytics permissions, notification
 * ownership, and the live-update cursor's tenant and visibility scoping.
 * Runs against a server and the seeded demo database (see tenant-isolation.test.ts).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db/create-client";
import { BASE_URL, TestClient, signedIn } from "./helpers";

type Ok<T> = { data: T };
type Cursor = { cursor: string; unread: number };
type Notifications = { unread: number; items: { id: string; title: string; link: string | null }[] };

const db = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
const created: string[] = [];

let agent: TestClient;
let customer: TestClient;
let globexAgent: TestClient;
let acmeId: string;
let globexId: string;
let agentUserId: string;
let customerUserId: string;
let globexAgentUserId: string;
let customerTicketId: string;

async function notification(organizationId: string, userId: string, title: string, link = "/tickets/x") {
  const n = await db.notification.create({ data: { organizationId, userId, type: "TICKET_REPLY", title, link } });
  created.push(n.id);
  return n.id;
}

async function cursorOf(client: TestClient) {
  const { status, body } = await client.json<Ok<Cursor>>("/api/updates");
  expect(status).toBe(200);
  return body.data;
}

describe.skipIf(!BASE_URL)("analytics, notifications and live updates", () => {
  beforeAll(async () => {
    const [acme, globex, users] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { slug: "acme-cloud" } }),
      db.organization.findUniqueOrThrow({ where: { slug: "globex" } }),
      db.user.findMany({ where: { email: { in: ["agent@acme.test", "customer@acme.test", "agent@globex.test"] } } }),
    ]);
    acmeId = acme.id;
    globexId = globex.id;
    const id = (email: string) => users.find((u) => u.email === email)!.id;
    agentUserId = id("agent@acme.test");
    customerUserId = id("customer@acme.test");
    globexAgentUserId = id("agent@globex.test");
    customerTicketId = (await db.ticket.findFirstOrThrow({
      where: { organizationId: acmeId, customerId: customerUserId, archivedAt: null },
    })).id;

    [agent, customer, globexAgent] = await Promise.all([
      signedIn("agent@acme.test"),
      signedIn("customer@acme.test"),
      signedIn("agent@globex.test"),
    ]);
    // Pin each session to its home workspace.
    await agent.json("/api/organizations/active", { method: "PUT", json: { organizationId: acmeId } });
    await customer.json("/api/organizations/active", { method: "PUT", json: { organizationId: acmeId } });
    await globexAgent.json("/api/organizations/active", { method: "PUT", json: { organizationId: globexId } });
  });

  afterAll(async () => {
    await db.notification.deleteMany({ where: { id: { in: created } } });
    await db.message.deleteMany({ where: { ticketId: customerTicketId, body: { startsWith: "[live-test]" } } });
    await db.$disconnect();
  });

  // ─── Analytics ────────────────────────────────────────────────────────────

  it("refuses analytics to customers and signed-out callers", async () => {
    expect((await customer.json("/api/analytics")).status).toBe(403);
    expect((await new TestClient().json("/api/analytics")).status).toBe(401);
  });

  it("returns one bucket per day for the chosen range, and falls back to 30 days", async () => {
    const week = await agent.json<Ok<{ days: number; daily: unknown[] }>>("/api/analytics?days=7");
    expect(week.status).toBe(200);
    expect(week.body.data.days).toBe(7);
    expect(week.body.data.daily).toHaveLength(7);

    const bogus = await agent.json<Ok<{ days: number; daily: unknown[] }>>("/api/analytics?days=9999");
    expect(bogus.body.data.days).toBe(30);
    expect(bogus.body.data.daily).toHaveLength(30);
  });

  it("keeps the chart, the headline and the split consistent", async () => {
    const { body } = await agent.json<Ok<{
      daily: { assistant: number; team: number }[];
      totals: { created: number; assistant: number; team: number; assistantRate: number | null };
    }>>("/api/analytics?days=90");
    const { daily, totals } = body.data;
    expect(totals.created).toBeGreaterThan(0);
    expect(daily.reduce((s, d) => s + d.assistant, 0)).toBe(totals.assistant);
    expect(daily.reduce((s, d) => s + d.team, 0)).toBe(totals.team);
    expect(totals.assistant + totals.team).toBe(totals.created);
    expect(totals.assistantRate).toBeCloseTo(totals.assistant / totals.created);
  });

  it("only counts the caller's own workspace", async () => {
    const acme = await agent.json<Ok<{ totals: { created: number } }>>("/api/analytics?days=90");
    const globex = await globexAgent.json<Ok<{ totals: { created: number } }>>("/api/analytics?days=90");
    const globexTickets = await db.ticket.count({ where: { organizationId: globexId, archivedAt: null } });
    expect(globex.body.data.totals.created).toBeLessThanOrEqual(globexTickets);
    expect(acme.body.data.totals.created).not.toBe(globex.body.data.totals.created);
  });

  // ─── Notifications ────────────────────────────────────────────────────────

  it("lists only the caller's notifications in the active workspace", async () => {
    await notification(acmeId, agentUserId, "[live-test] for the acme agent");
    await notification(globexId, globexAgentUserId, "[live-test] for the globex agent");
    // Same user, other workspace: must not leak into the Acme list.
    await notification(globexId, agentUserId, "[live-test] acme agent, but in globex");

    const { status, body } = await agent.json<Ok<Notifications>>("/api/notifications");
    expect(status).toBe(200);
    const titles = body.data.items.map((n) => n.title);
    expect(titles).toContain("[live-test] for the acme agent");
    expect(titles).not.toContain("[live-test] for the globex agent");
    expect(titles).not.toContain("[live-test] acme agent, but in globex");
  });

  it("rewrites ticket links to the customer portal for customers", async () => {
    await notification(acmeId, customerUserId, "[live-test] customer link", `/tickets/${customerTicketId}`);
    const { body } = await customer.json<Ok<Notifications>>("/api/notifications");
    const item = body.data.items.find((n) => n.title === "[live-test] customer link");
    expect(item?.link).toBe(`/support/${customerTicketId}`);
  });

  it("cannot mark someone else's notification read, by id or with all", async () => {
    const theirs = await notification(globexId, globexAgentUserId, "[live-test] not yours");
    const byId = await agent.json<Ok<{ unread: number }>>("/api/notifications/read", { method: "POST", json: { ids: [theirs] } });
    expect(byId.status).toBe(200);
    await agent.json("/api/notifications/read", { method: "POST", json: { all: true } });
    expect((await db.notification.findUniqueOrThrow({ where: { id: theirs } })).readAt).toBeNull();
  });

  it("marks the caller's own notifications read", async () => {
    const mine = await notification(acmeId, agentUserId, "[live-test] mark me");
    const { body } = await agent.json<Ok<{ unread: number }>>("/api/notifications/read", { method: "POST", json: { ids: [mine] } });
    expect((await db.notification.findUniqueOrThrow({ where: { id: mine } })).readAt).not.toBeNull();
    expect(body.data.unread).toBe(
      await db.notification.count({ where: { userId: agentUserId, organizationId: acmeId, readAt: null } }),
    );
  });

  it("rejects malformed and non-JSON read requests", async () => {
    expect((await agent.json("/api/notifications/read", { method: "POST", json: { ids: [] } })).status).toBe(422);
    const form = await agent.json("/api/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "all=true",
    });
    expect(form.status).toBe(400);
  });

  // ─── Live-update cursor ───────────────────────────────────────────────────

  it("requires a session", async () => {
    expect((await new TestClient().json("/api/updates")).status).toBe(401);
  });

  it("moves for staff and the customer when a public message arrives", async () => {
    const [staffBefore, customerBefore] = await Promise.all([cursorOf(agent), cursorOf(customer)]);
    await db.message.create({
      data: { organizationId: acmeId, ticketId: customerTicketId, authorType: "AGENT", authorId: agentUserId, body: "[live-test] public reply" },
    });
    expect((await cursorOf(agent)).cursor).not.toBe(staffBefore.cursor);
    expect((await cursorOf(customer)).cursor).not.toBe(customerBefore.cursor);
  });

  it("doesn't move for the customer on an internal note, or for another workspace", async () => {
    const [staffBefore, customerBefore, globexBefore] = await Promise.all([cursorOf(agent), cursorOf(customer), cursorOf(globexAgent)]);
    await db.message.create({
      data: { organizationId: acmeId, ticketId: customerTicketId, authorType: "AGENT", authorId: agentUserId, body: "[live-test] internal note", isInternal: true },
    });
    expect((await cursorOf(agent)).cursor).not.toBe(staffBefore.cursor);
    expect((await cursorOf(customer)).cursor).toBe(customerBefore.cursor);
    expect((await cursorOf(globexAgent)).cursor).toBe(globexBefore.cursor);
  });

  it("reports the unread count with the cursor", async () => {
    await notification(acmeId, agentUserId, "[live-test] unread count");
    const { unread } = await cursorOf(agent);
    expect(unread).toBe(await db.notification.count({ where: { userId: agentUserId, organizationId: acmeId, readAt: null } }));
  });
});
