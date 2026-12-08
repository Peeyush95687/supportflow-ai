/**
 * Security tests: tenant isolation and RBAC, against a running server and the
 * seeded demo database (two tenants: Acme Cloud and Globex Retail).
 *
 *   npm run db:seed
 *   npm run build && npm start          # or npm run dev
 *   TEST_BASE_URL=http://localhost:3000 npm run test:integration
 *
 * Skipped when TEST_BASE_URL is not set.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db/create-client";
import { ACTIVE_ORG_COOKIE } from "@/lib/tenant/cookie";
import { BASE_URL, TestClient } from "./helpers";

// One session per user per run (login is rate-limited to 10 per 15 minutes).
// Each session explicitly selects its home tenant, so results don't depend on
// which workspace happens to be the user's default (a user may belong to several).
const sessions = new Map<string, Promise<TestClient>>();
const signedIn = (email: string) => {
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

type Member = { id: string; role: string; user: { email: string } };
type ApiError = { error: { code: string; message: string } };

const db = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
let acmeId: string;
let globexId: string;
let acmeAgentMembershipId: string;
let acmeOwnerMembershipId: string;

describe.skipIf(!BASE_URL)("tenant isolation and RBAC", () => {
  beforeAll(async () => {
    const [acme, globex] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { slug: "acme-cloud" } }),
      db.organization.findUniqueOrThrow({ where: { slug: "globex" } }),
    ]);
    acmeId = acme.id;
    globexId = globex.id;
    const ms = await db.membership.findMany({
      where: { organizationId: acmeId },
      include: { user: { select: { email: true } } },
    });
    acmeAgentMembershipId = ms.find((m) => m.user.email === "agent@acme.test")!.id;
    acmeOwnerMembershipId = ms.find((m) => m.user.email === "owner@acme.test")!.id;
  });

  afterAll(async () => {
    // Undo invitations created by these tests and restore the demo roles.
    await db.invitation.deleteMany({ where: { email: { endsWith: "@isolation.test" } } });
    await db.membership.update({ where: { id: acmeAgentMembershipId }, data: { role: "AGENT" } });
    await db.rateLimitBucket.deleteMany({
      where: { OR: [{ key: { startsWith: "login:", endsWith: ".test" } }, { key: `invite:${acmeId}` }] },
    });
    await db.$disconnect();
  });

  describe("authentication", () => {
    it("rejects API calls without a session (401)", async () => {
      const { status, body } = await new TestClient().json<ApiError>("/api/members");
      expect(status).toBe(401);
      expect(body.error.code).toBe("UNAUTHORIZED");
    });

    it("rejects a wrong password", async () => {
      await expect(new TestClient().signIn("owner@acme.test", "wrong-password1")).rejects.toThrow();
    });

    it("redirects signed-out page visits to /login", async () => {
      const res = await new TestClient().request("/dashboard");
      expect([302, 307]).toContain(res.status);
      const location = new URL(res.headers.get("location")!, BASE_URL);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("callbackUrl")).toBe("/dashboard");
    });
  });

  describe("cross-tenant access is denied", () => {
    it("can't switch into a workspace you don't belong to (404, not 403)", async () => {
      const globex = await signedIn("owner@globex.test");
      const { status } = await globex.json("/api/organizations/active", { method: "PUT", json: { organizationId: acmeId } });
      expect(status).toBe(404);
    });

    it("ignores a forged active-workspace cookie", async () => {
      const globex = await new TestClient().signIn("owner@globex.test");
      globex.setCookie(ACTIVE_ORG_COOKIE, acmeId);
      const { status, body } = await globex.json<{ data: Member[] }>("/api/members");
      expect(status).toBe(200);
      const emails = body.data.map((m) => m.user.email);
      expect(emails.every((e) => e.endsWith("@globex.test"))).toBe(true);
      expect(emails).not.toContain("owner@acme.test");
    });

    it("can't change the role of another tenant's member", async () => {
      const globex = await signedIn("owner@globex.test");
      const { status } = await globex.json(`/api/members/${acmeAgentMembershipId}`, {
        method: "PATCH",
        json: { role: "CUSTOMER" },
      });
      expect(status).toBe(404);
      const unchanged = await db.membership.findUniqueOrThrow({ where: { id: acmeAgentMembershipId } });
      expect(unchanged.role).toBe("AGENT");
    });

    it("can't remove another tenant's member", async () => {
      const globex = await signedIn("owner@globex.test");
      const { status } = await globex.json(`/api/members/${acmeOwnerMembershipId}`, { method: "DELETE" });
      expect(status).toBe(404);
      expect(await db.membership.count({ where: { id: acmeOwnerMembershipId } })).toBe(1);
    });

    it("can't revoke another tenant's invitation", async () => {
      const acme = await signedIn("owner@acme.test");
      const created = await acme.json<{ data: { invitation: { id: string } } }>("/api/invitations", {
        method: "POST",
        json: { email: "x@isolation.test", role: "AGENT" },
      });
      expect(created.status).toBe(201);

      const globex = await signedIn("owner@globex.test");
      const { status } = await globex.json(`/api/invitations/${created.body.data.invitation.id}`, { method: "DELETE" });
      expect(status).toBe(404);
    });

    it("lists only workspaces the user belongs to", async () => {
      const globex = await signedIn("owner@globex.test");
      const { body } = await globex.json<{ data: { id: string }[] }>("/api/organizations");
      expect(body.data.map((o) => o.id)).toEqual([globexId]);
    });
  });

  describe("role-based access control", () => {
    it("forbids customers from reading the member list", async () => {
      const customer = await signedIn("customer@acme.test");
      expect((await customer.json("/api/members")).status).toBe(403);
    });

    it("forbids agents from inviting", async () => {
      const agent = await signedIn("agent@acme.test");
      const { status } = await agent.json("/api/invitations", { method: "POST", json: { email: "a@isolation.test", role: "AGENT" } });
      expect(status).toBe(403);
    });

    it("forbids admins from inviting owners or promoting to admin", async () => {
      const admin = await signedIn("admin@acme.test");
      const invite = await admin.json("/api/invitations", { method: "POST", json: { email: "b@isolation.test", role: "OWNER" } });
      expect(invite.status).toBe(403);
      const promote = await admin.json(`/api/members/${acmeAgentMembershipId}`, { method: "PATCH", json: { role: "ADMIN" } });
      expect(promote.status).toBe(403);
    });

    it("forbids changing your own role", async () => {
      const owner = await signedIn("owner@acme.test");
      const { status } = await owner.json(`/api/members/${acmeOwnerMembershipId}`, { method: "PATCH", json: { role: "AGENT" } });
      expect(status).toBe(403);
    });

    it("protects the last owner from leaving", async () => {
      const owner = await signedIn("owner@acme.test");
      const { status, body } = await owner.json<ApiError>(`/api/members/${acmeOwnerMembershipId}`, { method: "DELETE" });
      expect(status).toBe(409);
      expect(body.error.message).toMatch(/at least one owner/);
    });

    it("applies a role change on the very next request", async () => {
      const agent = await signedIn("agent@acme.test");
      expect((await agent.json("/api/members")).status).toBe(200);

      const owner = await signedIn("owner@acme.test");
      expect((await owner.json(`/api/members/${acmeAgentMembershipId}`, { method: "PATCH", json: { role: "CUSTOMER" } })).status).toBe(200);

      // Same session cookie, no re-login: access is gone immediately.
      expect((await agent.json("/api/members")).status).toBe(403);
    });
  });

  describe("invitations", () => {
    it("can't be accepted by a different email", async () => {
      const owner = await signedIn("owner@acme.test");
      const { body } = await owner.json<{ data: { inviteUrl: string } }>("/api/invitations", {
        method: "POST",
        json: { email: "someone@isolation.test", role: "AGENT" },
      });
      const token = body.data.inviteUrl.split("/invite/")[1];

      const globex = await signedIn("owner@globex.test");
      const { status } = await globex.json("/api/invitations/accept", { method: "POST", json: { token } });
      expect(status).toBe(403);
      expect(await db.membership.count({ where: { organizationId: acmeId, user: { email: "owner@globex.test" } } })).toBe(0);
    });

    it("stores only a hash of the token", async () => {
      const owner = await signedIn("owner@acme.test");
      const { body } = await owner.json<{ data: { inviteUrl: string } }>("/api/invitations", {
        method: "POST",
        json: { email: "hash@isolation.test", role: "CUSTOMER" },
      });
      const token = body.data.inviteUrl.split("/invite/")[1];
      expect(await db.invitation.count({ where: { tokenHash: token } })).toBe(0);
    });
  });

  describe("input handling", () => {
    it("rejects non-JSON bodies (CSRF hardening)", async () => {
      const owner = await signedIn("owner@acme.test");
      const res = await owner.request("/api/invitations", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=c@isolation.test&role=AGENT",
      });
      expect(res.status).toBe(400);
    });

    it("returns 422 with field details for invalid input", async () => {
      const owner = await signedIn("owner@acme.test");
      const { status, body } = await owner.json<ApiError>("/api/invitations", { method: "POST", json: { email: "nope", role: "AGENT" } });
      expect(status).toBe(422);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });
  });
});
