/**
 * The AI assistant end to end: a customer writes, the server answers from the
 * workspace's own knowledge base in the background (or hands off), and the
 * customer's feedback resolves or escalates the ticket.
 *
 * Runs against a server started with AI_PROVIDER=offline and the seeded demo
 * data (indexed with the same provider):
 *
 *   AI_PROVIDER=offline npm run db:seed
 *   AI_PROVIDER=offline npm start
 *   TEST_BASE_URL=http://localhost:3000 npm run test:integration
 *
 * Tickets created here have subjects starting with "[itest]" and are deleted afterwards.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db/create-client";
import { BASE_URL, TestClient } from "./helpers";

const db = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
const TAG = "[itest]";
let acmeId: string;
let globexId: string;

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

type Source = { n: number; documentId: string; chunkId: string; title: string };
type Message = { id: string; body: string; authorType: string; sources: Source[] | null };
type Detail = { id: string; status: string; needsHuman: boolean; firstResponseAt: string | null; messages: Message[] };

async function open(email: string, subject: string, body: string) {
  const res = await (await as(email)).json<{ data: { id: string } }>("/api/tickets", {
    method: "POST",
    json: { subject: `${TAG} ${subject}`, body },
  });
  expect(res.status).toBe(201);
  return res.body.data.id;
}

/** Polls until the AI has posted after the customer's latest message. */
async function waitForAi(email: string, ticketId: string): Promise<{ detail: Detail; ai: Message }> {
  const client = await as(email);
  for (let i = 0; i < 40; i++) {
    const { body } = await client.json<{ data: Detail }>(`/api/tickets/${ticketId}`);
    const last = body.data.messages.at(-1);
    if (last?.authorType === "AI") return { detail: body.data, ai: last };
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The assistant never replied");
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!BASE_URL)("AI assistant", () => {
  let acmeDocIds: Set<string>;
  let globexDocIds: Set<string>;
  let answeredTicket: string;
  let answer: Message;

  beforeAll(async () => {
    const [acme, globex] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { slug: "acme-cloud" } }),
      db.organization.findUniqueOrThrow({ where: { slug: "globex" } }),
    ]);
    acmeId = acme.id;
    globexId = globex.id;
    const docs = await db.document.findMany({ select: { id: true, organizationId: true } });
    acmeDocIds = new Set(docs.filter((d) => d.organizationId === acmeId).map((d) => d.id));
    globexDocIds = new Set(docs.filter((d) => d.organizationId === globexId).map((d) => d.id));
    expect(acmeDocIds.size, "seed the demo knowledge base first").toBeGreaterThan(0);

    answeredTicket = await open("customer@acme.test", "Card refund timing", "I cancelled my plan. How long do card refunds take to appear?");
    ({ ai: answer } = await waitForAi("customer@acme.test", answeredTicket));
  });

  afterAll(async () => {
    await db.organization.update({ where: { id: acmeId }, data: { aiEnabled: true } });
    await db.ticket.deleteMany({ where: { subject: { startsWith: TAG } } });
    await db.rateLimitBucket.deleteMany({
      where: { OR: [{ key: { startsWith: "login:", endsWith: ".test" } }, { key: { startsWith: "ai-answer:" } }] },
    });
    await db.$disconnect();
  });

  it("answers from the workspace's knowledge base with citations", async () => {
    expect(answer.sources?.length).toBeGreaterThan(0);
    expect(answer.body).toMatch(/\[1\]/);
    expect(answer.body).toMatch(/business days/);
    for (const s of answer.sources!) expect(acmeDocIds.has(s.documentId)).toBe(true);

    const { body } = await (await as("agent@acme.test")).json<{ data: Detail }>(`/api/tickets/${answeredTicket}`);
    expect(body.data.status).toBe("WAITING");
    expect(body.data.firstResponseAt).not.toBeNull();
  });

  it("another workspace's customer never gets this workspace's sources", async () => {
    const id = await open("customer@globex.test", "Card refund timing", "How long do card refunds take to appear?");
    const { ai } = await waitForAi("customer@globex.test", id);
    for (const s of ai.sources ?? []) {
      expect(acmeDocIds.has(s.documentId)).toBe(false);
      expect(globexDocIds.has(s.documentId)).toBe(true);
    }
  });

  it("hands off to a person when the knowledge base doesn't cover the question", async () => {
    const id = await open("customer@acme.test", "Seashell payments", "Can I pay my invoice in seashells at your Martian office?");
    const { detail, ai } = await waitForAi("customer@acme.test", id);
    expect(ai.sources ?? []).toEqual([]);
    expect(ai.body).toMatch(/support team/);
    expect(detail.needsHuman).toBe(true);

    const [event, notifications] = await Promise.all([
      db.ticketEvent.findFirst({ where: { ticketId: id, type: "AI_HANDOFF" } }),
      db.notification.count({ where: { organizationId: acmeId, type: "HANDOFF_REQUESTED", link: `/tickets/${id}` } }),
    ]);
    expect(["no-sources", "not-answerable"]).toContain(event?.toValue);
    expect(notifications).toBeGreaterThan(0);
  });

  describe("feedback", () => {
    it("only the ticket's customer can rate an answer", async () => {
      const path = `/api/tickets/${answeredTicket}/messages/${answer.id}/feedback`;
      const staff = await (await as("agent@acme.test")).request(path, { method: "POST", json: { rating: "HELPFUL" } });
      expect(staff.status).toBe(403);
      const other = await (await as("customer2@acme.test")).request(path, { method: "POST", json: { rating: "HELPFUL" } });
      expect(other.status).toBe(404);
      const globex = await (await as("customer@globex.test")).request(path, { method: "POST", json: { rating: "HELPFUL" } });
      expect(globex.status).toBe(404);
    });

    it("'helpful' resolves the ticket, once", async () => {
      const customer = await as("customer@acme.test");
      const path = `/api/tickets/${answeredTicket}/messages/${answer.id}/feedback`;
      expect((await customer.request(path, { method: "POST", json: { rating: "HELPFUL" } })).status).toBe(201);
      expect((await customer.request(path, { method: "POST", json: { rating: "NOT_HELPFUL" } })).status).toBe(409);
      const { body } = await customer.json<{ data: Detail }>(`/api/tickets/${answeredTicket}`);
      expect(body.data.status).toBe("RESOLVED");
    });

    it("'not helpful' brings in a person straight away", async () => {
      const id = await open("customer@acme.test", "Password reset", "The password reset email never arrives. I checked spam.");
      const { ai } = await waitForAi("customer@acme.test", id);
      expect(ai.sources?.length).toBeGreaterThan(0);
      const customer = await as("customer@acme.test");
      const res = await customer.request(`/api/tickets/${id}/messages/${ai.id}/feedback`, { method: "POST", json: { rating: "NOT_HELPFUL" } });
      expect(res.status).toBe(201);
      const { body } = await customer.json<{ data: Detail }>(`/api/tickets/${id}`);
      expect(body.data.needsHuman).toBe(true);
      expect(body.data.messages.at(-1)?.body).toMatch(/take over/);
    });

    it("handoff messages can't be rated", async () => {
      const id = await open("customer@acme.test", "Seashells again", "Do you accept seashells?");
      const { ai } = await waitForAi("customer@acme.test", id);
      const res = await (await as("customer@acme.test")).request(`/api/tickets/${id}/messages/${ai.id}/feedback`, {
        method: "POST",
        json: { rating: "HELPFUL" },
      });
      expect(res.status).toBe(422);
    });
  });

  describe("when the AI stays quiet", () => {
    it("after an agent takes over, new customer messages get no AI reply", async () => {
      const id = await open("customer@acme.test", "Webhook signatures", "My webhook signature check fails every time.");
      await waitForAi("customer@acme.test", id);
      expect((await (await as("agent@acme.test")).request(`/api/tickets/${id}/takeover`, { method: "POST" })).status).toBe(200);

      const customer = await as("customer@acme.test");
      await customer.request(`/api/tickets/${id}/messages`, { method: "POST", json: { body: "Still failing. How do I verify the webhook signature?" } });
      await pause(4000);
      const { body } = await customer.json<{ data: Detail }>(`/api/tickets/${id}`);
      expect(body.data.messages.at(-1)?.authorType).toBe("CUSTOMER");
    });

    it("once an agent replies publicly, the AI stops answering that ticket", async () => {
      const id = await open("customer@acme.test", "API limits", "We get 429 errors from the API. What are the rate limits?");
      await waitForAi("customer@acme.test", id);
      const agent = await as("agent@acme.test");
      expect((await agent.request(`/api/tickets/${id}/messages`, { method: "POST", json: { body: "Looking at your logs now." } })).status).toBe(201);

      const customer = await as("customer@acme.test");
      await customer.request(`/api/tickets/${id}/messages`, { method: "POST", json: { body: "Thanks. What are the API rate limits per key?" } });
      await pause(4000);
      const { body } = await customer.json<{ data: Detail }>(`/api/tickets/${id}`);
      expect(body.data.messages.at(-1)?.authorType).toBe("CUSTOMER");
    });

    it("with AI answers switched off for the workspace, tickets go straight to the team", async () => {
      await db.organization.update({ where: { id: acmeId }, data: { aiEnabled: false } });
      try {
        const id = await open("customer@acme.test", "Refunds with AI off", "How long do card refunds take?");
        await pause(4000);
        const { body } = await (await as("customer@acme.test")).json<{ data: Detail }>(`/api/tickets/${id}`);
        expect(body.data.messages.map((m) => m.authorType)).toEqual(["CUSTOMER"]);
      } finally {
        await db.organization.update({ where: { id: acmeId }, data: { aiEnabled: true } });
      }
    });

    it("staff-opened tickets don't trigger the AI", async () => {
      const customer = await db.user.findUniqueOrThrow({ where: { email: "customer@acme.test" } });
      const res = await (await as("agent@acme.test")).json<{ data: { id: string } }>("/api/tickets", {
        method: "POST",
        json: { subject: `${TAG} Phone call follow-up`, body: "Following up on your call about refunds.", customerId: customer.id },
      });
      expect(res.status).toBe(201);
      await pause(3000);
      const { body } = await (await as("agent@acme.test")).json<{ data: Detail }>(`/api/tickets/${res.body.data.id}`);
      expect(body.data.messages.some((m) => m.authorType === "AI")).toBe(false);
    });
  });
});

