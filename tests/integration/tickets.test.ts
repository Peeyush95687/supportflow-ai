/**
 * Ticket security and workflow tests against a running server and the seeded
 * demo database. Every ticket created here has a subject starting with
 * "[itest]" and is deleted afterwards.
 *
 *   TEST_BASE_URL=http://localhost:3000 npm run test:integration
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db/create-client";
import { BASE_URL, TestClient } from "./helpers";

const db = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
const TAG = "[itest]";
let acmeId: string;
let globexId: string;
const userIds: Record<string, string> = {};

const sessions = new Map<string, Promise<TestClient>>();
const as = (email: string) => {
  if (!sessions.has(email)) {
    sessions.set(
      email,
      (async () => {
        const client = await new TestClient().signIn(email);
        const organizationId = email.endsWith("@globex.test") ? globexId : acmeId;
        const { status } = await client.json("/api/organizations/active", { method: "PUT", json: { organizationId } });
        if (status !== 200) throw new Error(`Could not select home workspace for ${email}`);
        return client;
      })(),
    );
  }
  return sessions.get(email)!;
};

type Ticket = { id: string; number: number; status: string; assigneeId?: string | null };
type Message = { id: string; body: string; isInternal: boolean };
type Detail = Ticket & { messages: Message[]; events: unknown[] };

async function customerTicket(email = "customer@acme.test", subject = "needs help") {
  const res = await (await as(email)).json<{ data: Ticket }>("/api/tickets", {
    method: "POST",
    json: { subject: `${TAG} ${subject}`, body: "Something is broken, please take a look." },
  });
  expect(res.status).toBe(201);
  return res.body.data;
}

describe.skipIf(!BASE_URL)("tickets", () => {
  let acmeTicket: Ticket;

  beforeAll(async () => {
    const [acme, globex, users] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { slug: "acme-cloud" } }),
      db.organization.findUniqueOrThrow({ where: { slug: "globex" } }),
      db.user.findMany({ where: { email: { endsWith: ".test" } }, select: { id: true, email: true } }),
    ]);
    acmeId = acme.id;
    globexId = globex.id;
    for (const u of users) userIds[u.email] = u.id;
    // These tests are about ticket rules; keep the AI assistant from replying
    // in the background and changing statuses mid-test (ai.test.ts covers it).
    await db.organization.updateMany({ where: { id: { in: [acmeId, globexId] } }, data: { aiEnabled: false } });
    acmeTicket = await customerTicket();
  });

  afterAll(async () => {
    await db.organization.updateMany({ where: { id: { in: [acmeId, globexId] } }, data: { aiEnabled: true } });
    await db.ticket.deleteMany({ where: { subject: { startsWith: TAG } } });
    await db.rateLimitBucket.deleteMany({ where: { key: { startsWith: "login:", endsWith: ".test" } } });
    await db.$disconnect();
  });

  describe("tenant isolation", () => {
    it("another workspace's staff get 404 on every ticket endpoint", async () => {
      const globex = await as("owner@globex.test");
      const id = acmeTicket.id;
      const calls = await Promise.all([
        globex.request(`/api/tickets/${id}`),
        globex.request(`/api/tickets/${id}`, { method: "PATCH", json: { status: "CLOSED" } }),
        globex.request(`/api/tickets/${id}`, { method: "DELETE" }),
        globex.request(`/api/tickets/${id}/messages`),
        globex.request(`/api/tickets/${id}/messages`, { method: "POST", json: { body: "hi" } }),
        globex.request(`/api/tickets/${id}/assign`, { method: "POST", json: { assigneeId: null } }),
        globex.request(`/api/tickets/${id}/takeover`, { method: "POST" }),
      ]);
      expect(calls.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404, 404]);
    });

    it("the list never includes another workspace's tickets", async () => {
      const { body } = await (await as("agent@globex.test")).json<{ data: { tickets: Ticket[] } }>(
        `/api/tickets?q=${encodeURIComponent(TAG)}`,
      );
      expect(body.data.tickets.find((t) => t.id === acmeTicket.id)).toBeUndefined();
    });

    it("staff cannot assign a ticket to a user from another workspace", async () => {
      const res = await (await as("agent@acme.test")).request(`/api/tickets/${acmeTicket.id}/assign`, {
        method: "POST",
        json: { assigneeId: userIds["agent@globex.test"] },
      });
      expect(res.status).toBe(422);
    });
  });

  describe("customer scope", () => {
    it("a customer cannot open another customer's ticket", async () => {
      const res = await (await as("customer2@acme.test")).request(`/api/tickets/${acmeTicket.id}`);
      expect(res.status).toBe(404);
    });

    it("customers never see internal notes or activity history", async () => {
      const agent = await as("agent@acme.test");
      const note = await agent.json(`/api/tickets/${acmeTicket.id}/messages`, {
        method: "POST",
        json: { body: "Internal: customer is on the legacy plan", internal: true },
      });
      expect(note.status).toBe(201);

      const staffView = await agent.json<{ data: Detail }>(`/api/tickets/${acmeTicket.id}`);
      expect(staffView.body.data.messages.some((m) => m.isInternal)).toBe(true);
      expect(staffView.body.data.events.length).toBeGreaterThan(0);

      const customerView = await (await as("customer@acme.test")).json<{ data: Detail }>(`/api/tickets/${acmeTicket.id}`);
      expect(customerView.status).toBe(200);
      expect(customerView.body.data.messages.some((m) => m.isInternal)).toBe(false);
      expect(customerView.body.data.messages.some((m) => m.body.startsWith("Internal:"))).toBe(false);
      expect(customerView.body.data.events).toEqual([]);
    });

    it("customers cannot write internal notes, change, assign or archive tickets", async () => {
      const customer = await as("customer@acme.test");
      const id = acmeTicket.id;
      const calls = await Promise.all([
        customer.request(`/api/tickets/${id}/messages`, { method: "POST", json: { body: "sneaky", internal: true } }),
        customer.request(`/api/tickets/${id}`, { method: "PATCH", json: { priority: "URGENT" } }),
        customer.request(`/api/tickets/${id}/assign`, { method: "POST", json: { assigneeId: null } }),
        customer.request(`/api/tickets/${id}`, { method: "DELETE" }),
      ]);
      expect(calls.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    });
  });

  describe("roles", () => {
    it("agents cannot archive; admins can, and can restore", async () => {
      const ticket = await customerTicket(undefined, "archive me");
      expect((await (await as("agent@acme.test")).request(`/api/tickets/${ticket.id}`, { method: "DELETE" })).status).toBe(403);

      const admin = await as("admin@acme.test");
      expect((await admin.request(`/api/tickets/${ticket.id}`, { method: "DELETE" })).status).toBe(200);
      // Archived tickets disappear for the customer.
      expect((await (await as("customer@acme.test")).request(`/api/tickets/${ticket.id}`)).status).toBe(404);
      expect((await admin.request(`/api/tickets/${ticket.id}/restore`, { method: "POST" })).status).toBe(200);
    });

    it("tickets can only be assigned to staff", async () => {
      const res = await (await as("agent@acme.test")).request(`/api/tickets/${acmeTicket.id}/assign`, {
        method: "POST",
        json: { assigneeId: userIds["customer2@acme.test"] },
      });
      expect(res.status).toBe(422);
    });
  });

  describe("workflow", () => {
    it("a staff reply picks the ticket up; a customer reply on WAITING reopens it", async () => {
      const ticket = await customerTicket(undefined, "workflow");
      const agent = await as("agent@acme.test");
      expect((await agent.request(`/api/tickets/${ticket.id}/messages`, { method: "POST", json: { body: "Looking now." } })).status).toBe(201);

      let detail = await agent.json<{ data: Detail }>(`/api/tickets/${ticket.id}`);
      expect(detail.body.data.status).toBe("IN_PROGRESS");
      expect(detail.body.data.assigneeId ?? (detail.body.data as { assignee?: { id: string } }).assignee?.id).toBe(
        userIds["agent@acme.test"],
      );

      await agent.request(`/api/tickets/${ticket.id}`, { method: "PATCH", json: { status: "WAITING" } });
      await (await as("customer@acme.test")).request(`/api/tickets/${ticket.id}/messages`, {
        method: "POST",
        json: { body: "Here are the details." },
      });
      detail = await agent.json<{ data: Detail }>(`/api/tickets/${ticket.id}`);
      expect(detail.body.data.status).toBe("OPEN");
    });

    it("nobody can reply publicly to a closed ticket", async () => {
      const ticket = await customerTicket(undefined, "closed");
      const agent = await as("agent@acme.test");
      await agent.request(`/api/tickets/${ticket.id}`, { method: "PATCH", json: { status: "CLOSED" } });
      const customerReply = await (await as("customer@acme.test")).request(`/api/tickets/${ticket.id}/messages`, {
        method: "POST",
        json: { body: "One more thing" },
      });
      expect(customerReply.status).toBe(409);
      const staffReply = await agent.request(`/api/tickets/${ticket.id}/messages`, { method: "POST", json: { body: "Hi" } });
      expect(staffReply.status).toBe(409);
    });

    it("concurrent creates get unique, consecutive numbers", async () => {
      const created = await Promise.all(Array.from({ length: 5 }, (_, i) => customerTicket(undefined, `race ${i}`)));
      const numbers = created.map((t) => t.number).sort((a, b) => a - b);
      expect(new Set(numbers).size).toBe(5);
      expect(numbers[4] - numbers[0]).toBe(4);
    });
  });
});
