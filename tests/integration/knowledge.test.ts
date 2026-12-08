/**
 * Knowledge base: permissions, tenant isolation (including the vector search)
 * and upload validation. Needs a server started with an embedding provider:
 *
 *   AI_PROVIDER=offline npm start   # no API key needed
 *   TEST_BASE_URL=http://localhost:3000 npm run test:integration
 *
 * Documents created here have titles starting with "[itest]" and are deleted afterwards.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db/create-client";
import { makePdf } from "../fixtures/pdf";
import { BASE_URL, TestClient } from "./helpers";

const db = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
const TAG = "[itest]";
const RUN = Date.now().toString(36); // makes file contents unique per run (duplicate detection)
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

type Doc = { id: string; title: string; status: "PROCESSING" | "READY" | "FAILED"; error?: string | null };
type Hit = { chunkId: string; documentId: string; title: string; content: string; score: number };

function upload(client: TestClient, name: string, content: string | Uint8Array<ArrayBuffer>, init: { title?: string; headers?: HeadersInit } = {}) {
  const form = new FormData();
  form.set("file", new File([content], name));
  if (init.title) form.set("title", init.title);
  return client.request("/api/knowledge/documents", { method: "POST", body: form, headers: init.headers });
}

async function waitUntilIndexed(client: TestClient, id: string): Promise<Doc> {
  for (let i = 0; i < 40; i++) {
    const { body } = await client.json<{ data: Doc }>(`/api/knowledge/documents/${id}`);
    if (body.data.status !== "PROCESSING") return body.data;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Document never finished indexing");
}

describe.skipIf(!BASE_URL)("knowledge base", () => {
  let acmeDoc: Doc;
  // A word that appears nowhere else, so search results are unambiguous.
  const secret = `zorblaxian${RUN}`;

  beforeAll(async () => {
    const [acme, globex] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { slug: "acme-cloud" } }),
      db.organization.findUniqueOrThrow({ where: { slug: "globex" } }),
    ]);
    acmeId = acme.id;
    globexId = globex.id;

    const admin = await as("admin@acme.test");
    const res = await upload(
      admin,
      "escalation-policy.md",
      `# Escalation policy\n\nThe ${secret} protocol: urgent outages are escalated to the on-call engineer within 15 minutes.\n`,
      { title: `${TAG} Escalation policy` },
    );
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as { data: Doc };
    acmeDoc = await waitUntilIndexed(admin, data.id);
  });

  afterAll(async () => {
    await db.document.deleteMany({ where: { title: { startsWith: TAG } } });
    await db.rateLimitBucket.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "login:", endsWith: ".test" } },
          { key: { startsWith: "knowledge-" } },
        ],
      },
    });
    await db.$disconnect();
  });

  it("indexes an upload in the background and makes it searchable", async () => {
    expect(acmeDoc.status, acmeDoc.error ?? "").toBe("READY");
    const { status, body } = await (await as("agent@acme.test")).json<{ data: Hit[] }>("/api/knowledge/search", {
      method: "POST",
      json: { query: `What is the ${secret} protocol?` },
    });
    expect(status).toBe(200);
    expect(body.data[0].documentId).toBe(acmeDoc.id);
    expect(body.data[0].content).toContain(secret);
  });

  describe("tenant isolation", () => {
    it("another workspace's search never returns this workspace's passages", async () => {
      const { status, body } = await (await as("owner@globex.test")).json<{ data: Hit[] }>("/api/knowledge/search", {
        method: "POST",
        json: { query: `What is the ${secret} protocol?`, limit: 10 },
      });
      expect(status).toBe(200);
      expect(body.data.some((h) => h.documentId === acmeDoc.id || h.content.includes(secret))).toBe(false);
    });

    it("another workspace's staff get 404 for this workspace's document", async () => {
      const globex = await as("owner@globex.test");
      const calls = await Promise.all([
        globex.request(`/api/knowledge/documents/${acmeDoc.id}`),
        globex.request(`/api/knowledge/documents/${acmeDoc.id}`, { method: "DELETE" }),
        globex.request(`/api/knowledge/documents/${acmeDoc.id}/reindex`, { method: "POST" }),
      ]);
      expect(calls.map((r) => r.status)).toEqual([404, 404, 404]);
    });

    it("the list only shows this workspace's documents", async () => {
      const { body } = await (await as("owner@globex.test")).json<{ data: Doc[] }>("/api/knowledge/documents");
      expect(body.data.find((d) => d.id === acmeDoc.id)).toBeUndefined();
    });
  });

  describe("roles", () => {
    it("agents can read and search but not upload, re-index or delete", async () => {
      const agent = await as("agent@acme.test");
      expect((await agent.request("/api/knowledge/documents")).status).toBe(200);
      const calls = await Promise.all([
        upload(agent, "notes.txt", `agent upload ${RUN}`),
        agent.request("/api/knowledge/articles", { method: "POST", json: { title: `${TAG} x`, body: "y".repeat(50) } }),
        agent.request(`/api/knowledge/documents/${acmeDoc.id}/reindex`, { method: "POST" }),
        agent.request(`/api/knowledge/documents/${acmeDoc.id}`, { method: "DELETE" }),
      ]);
      expect(calls.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    });

    it("customers can't see the knowledge base at all", async () => {
      const customer = await as("customer@acme.test");
      const calls = await Promise.all([
        customer.request("/api/knowledge/documents"),
        customer.request(`/api/knowledge/documents/${acmeDoc.id}`),
        customer.request("/api/knowledge/search", { method: "POST", json: { query: "refund" } }),
      ]);
      expect(calls.map((r) => r.status)).toEqual([403, 403, 403]);
    });
  });

  describe("uploads", () => {
    it("extracts PDFs on the server and records page numbers", async () => {
      const admin = await as("admin@acme.test");
      const pdf = makePdf([`Page one of the ${RUN} handbook covers onboarding.`, `Page two of the ${RUN} handbook covers offboarding.`]);
      const res = await upload(admin, "handbook.pdf", pdf, { title: `${TAG} Handbook` });
      expect(res.status).toBe(201);
      const { data } = (await res.json()) as { data: Doc };
      expect((await waitUntilIndexed(admin, data.id)).status).toBe("READY");
      const { body } = await admin.json<{ data: { chunks: { pageNumber: number | null; content: string }[] } }>(
        `/api/knowledge/documents/${data.id}`,
      );
      expect(body.data.chunks[0].pageNumber).toBe(1);
      expect(body.data.chunks.map((c) => c.content).join(" ")).toContain("offboarding");
    });

    it("rejects a file whose content doesn't match its extension", async () => {
      const res = await upload(await as("admin@acme.test"), "invoice.pdf", new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3]));
      expect(res.status).toBe(422);
    });

    it("rejects unsupported file types", async () => {
      const res = await upload(await as("admin@acme.test"), "deck.pptx", "PK not really");
      expect(res.status).toBe(422);
    });

    it("rejects the same file twice in one workspace", async () => {
      const admin = await as("admin@acme.test");
      const content = `Duplicate detection ${RUN}. This text only exists in this test run.`;
      const first = await upload(admin, "dup.txt", content, { title: `${TAG} dup` });
      expect(first.status).toBe(201);
      const second = await upload(admin, "dup-again.txt", content, { title: `${TAG} dup again` });
      expect(second.status).toBe(409);
    });

    it("blocks cross-site uploads by Origin", async () => {
      const res = await upload(await as("admin@acme.test"), "csrf.txt", `cross-site ${RUN}`, {
        title: `${TAG} csrf`,
        headers: { origin: "https://evil.example" },
      });
      expect(res.status).toBe(403);
    });

    it("articles are created, indexed and deleted", async () => {
      const admin = await as("admin@acme.test");
      const created = await admin.json<{ data: Doc }>("/api/knowledge/articles", {
        method: "POST",
        json: { title: `${TAG} Holiday hours ${RUN}`, body: "Support is closed on public holidays. Urgent issues go to the status page." },
      });
      expect(created.status).toBe(201);
      expect((await waitUntilIndexed(admin, created.body.data.id)).status).toBe("READY");
      expect((await admin.request(`/api/knowledge/documents/${created.body.data.id}`, { method: "DELETE" })).status).toBe(200);
      expect((await admin.request(`/api/knowledge/documents/${created.body.data.id}`)).status).toBe(404);
    });
  });
});
