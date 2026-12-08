/**
 * Seeds a demo environment: two isolated tenants with users of every role,
 * tickets in every status, conversations, activity history and a knowledge base.
 *
 * Idempotent: it removes the demo organizations (cascading their data) and
 * re-creates them. Users are upserted by email.
 *
 * Run: npx prisma db seed
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { createPrismaClient } from "../src/lib/db/create-client";
import { seedHistory } from "./seed-history";
import { seedKnowledge } from "./seed-knowledge";
import type {
  MessageAuthorType,
  Role,
  TicketPriority,
  TicketStatus,
} from "../src/generated/prisma/client";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL (or DIRECT_URL) is not set");

const prisma = createPrismaClient(url);

export const DEMO_PASSWORD = "Demo@12345";

const ORGS = [
  { slug: "acme-cloud", name: "Acme Cloud", brandColor: "#0F766E" },
  { slug: "globex", name: "Globex Retail", brandColor: "#B45309" },
] as const;

const USERS: { email: string; name: string; org: string; role: Role }[] = [
  { email: "owner@acme.test", name: "Priya Sharma", org: "acme-cloud", role: "OWNER" },
  { email: "admin@acme.test", name: "Rohan Mehta", org: "acme-cloud", role: "ADMIN" },
  { email: "agent@acme.test", name: "Ananya Iyer", org: "acme-cloud", role: "AGENT" },
  { email: "agent2@acme.test", name: "Karan Singh", org: "acme-cloud", role: "AGENT" },
  { email: "customer@acme.test", name: "Neha Gupta", org: "acme-cloud", role: "CUSTOMER" },
  { email: "customer2@acme.test", name: "Arjun Nair", org: "acme-cloud", role: "CUSTOMER" },
  // Customers behind the 30 days of history the analytics page charts.
  { email: "meera@acme-customers.test", name: "Meera Joshi", org: "acme-cloud", role: "CUSTOMER" },
  { email: "vikram@acme-customers.test", name: "Vikram Rao", org: "acme-cloud", role: "CUSTOMER" },
  { email: "sara@acme-customers.test", name: "Sara Khan", org: "acme-cloud", role: "CUSTOMER" },
  { email: "dev@acme-customers.test", name: "Dev Patel", org: "acme-cloud", role: "CUSTOMER" },
  { email: "owner@globex.test", name: "Sam Carter", org: "globex", role: "OWNER" },
  { email: "agent@globex.test", name: "Lena Ortiz", org: "globex", role: "AGENT" },
  { email: "customer@globex.test", name: "Tom Becker", org: "globex", role: "CUSTOMER" },
];

type SeedMessage = { author: MessageAuthorType; who?: string; body: string; internal?: boolean };
type SeedTicket = {
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  customer: string;
  assignee?: string;
  needsHuman?: boolean;
  daysAgo: number;
  messages: SeedMessage[];
};

const ACME_TICKETS: SeedTicket[] = [
  {
    subject: "Can't reset my password — email never arrives",
    status: "OPEN", priority: "HIGH", customer: "customer@acme.test", daysAgo: 0,
    messages: [
      { author: "CUSTOMER", body: "I requested a password reset three times but no email came through. Checked spam too." },
    ],
  },
  {
    subject: "Invoice shows double charge for November",
    status: "IN_PROGRESS", priority: "URGENT", customer: "customer2@acme.test",
    assignee: "agent@acme.test", daysAgo: 1,
    messages: [
      { author: "CUSTOMER", body: "My card was charged twice for the November invoice (INV-2291). Please refund one." },
      { author: "AGENT", who: "agent@acme.test", body: "Sorry about that, Arjun. I can see both charges and I've raised a refund with billing. You'll get a confirmation within 24 hours." },
      { author: "AGENT", who: "agent@acme.test", body: "Billing confirmed duplicate via Stripe — refund ref RF-8812.", internal: true },
    ],
  },
  {
    subject: "How do I export my data to CSV?",
    status: "RESOLVED", priority: "LOW", customer: "customer@acme.test", daysAgo: 4,
    messages: [
      { author: "CUSTOMER", body: "Is there a way to export all my projects as CSV?" },
      { author: "AI", body: "Yes. Go to Settings → Data → Export and choose CSV. Large exports are emailed to you as a download link." },
      { author: "CUSTOMER", body: "Found it, thanks!" },
    ],
  },
  {
    subject: "API returns 429 even under the documented limit",
    status: "WAITING", priority: "HIGH", customer: "customer2@acme.test",
    assignee: "agent2@acme.test", daysAgo: 2,
    messages: [
      { author: "CUSTOMER", body: "We're getting 429s at ~40 requests/min. The docs say the limit is 100/min." },
      { author: "AI", body: "I couldn't find enough information in our knowledge base to answer this reliably, so I've passed your question to our support team." },
      { author: "AGENT", who: "agent2@acme.test", body: "Thanks — could you send the X-Request-Id header from one of the failing calls so we can trace it?" },
    ],
    needsHuman: true,
  },
  {
    subject: "Request: SSO with Okta",
    status: "OPEN", priority: "MEDIUM", customer: "customer@acme.test", daysAgo: 6,
    messages: [{ author: "CUSTOMER", body: "Do you support SAML SSO with Okta on the Business plan?" }],
  },
  {
    subject: "Dashboard loads slowly in the morning",
    status: "CLOSED", priority: "MEDIUM", customer: "customer2@acme.test",
    assignee: "agent@acme.test", daysAgo: 12,
    messages: [
      { author: "CUSTOMER", body: "The analytics dashboard takes 20+ seconds to load around 9am." },
      { author: "AGENT", who: "agent@acme.test", body: "We traced this to a cache warm-up job and moved it to 6am. Should be fast now." },
    ],
  },
  {
    subject: "Webhook signatures failing verification",
    status: "IN_PROGRESS", priority: "HIGH", customer: "customer@acme.test",
    assignee: "agent2@acme.test", daysAgo: 3,
    messages: [
      { author: "CUSTOMER", body: "Our webhook handler rejects every event — the HMAC never matches." },
      { author: "AGENT", who: "agent2@acme.test", body: "Make sure you compute the HMAC over the raw request body, before JSON parsing. Most frameworks re-serialise it." },
    ],
  },
];

const GLOBEX_TICKETS: SeedTicket[] = [
  {
    subject: "Order #55120 arrived damaged",
    status: "OPEN", priority: "HIGH", customer: "customer@globex.test", daysAgo: 1,
    messages: [{ author: "CUSTOMER", body: "The glass panel was cracked on arrival. Photos attached to my email." }],
  },
  {
    subject: "Change delivery address",
    status: "RESOLVED", priority: "LOW", customer: "customer@globex.test",
    assignee: "agent@globex.test", daysAgo: 5,
    messages: [
      { author: "CUSTOMER", body: "Can I change the delivery address on an order that hasn't shipped?" },
      { author: "AGENT", who: "agent@globex.test", body: "Done — updated to the new address." },
    ],
  },
];

const hoursAgo = (d: number, h = 0) => new Date(Date.now() - (d * 24 + h) * 3_600_000);

async function main() {
  console.log("Seeding demo data…");
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  await prisma.organization.deleteMany({ where: { slug: { in: ORGS.map((o) => o.slug) } } });

  const orgIds = new Map<string, string>();
  for (const o of ORGS) {
    const org = await prisma.organization.create({
      data: { slug: o.slug, name: o.name, brandColor: o.brandColor, supportEmail: `support@${o.slug}.test` },
    });
    orgIds.set(o.slug, org.id);
  }

  const userIds = new Map<string, string>();
  for (const u of USERS) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, passwordHash },
      create: { email: u.email, name: u.name, passwordHash },
    });
    userIds.set(u.email, user.id);
    await prisma.membership.create({
      data: { userId: user.id, organizationId: orgIds.get(u.org)!, role: u.role },
    });
  }

  // Knowledge first: the seeded history cites its chunks.
  console.log("Knowledge base: %s", await seedKnowledge(prisma, orgIds, userIds));

  for (const [slug, tickets] of [["acme-cloud", ACME_TICKETS], ["globex", GLOBEX_TICKETS]] as const) {
    const organizationId = orgIds.get(slug)!;
    let number = 0;

    for (const t of tickets) {
      number += 1;
      const createdAt = hoursAgo(t.daysAgo, 3);
      const customerId = userIds.get(t.customer)!;
      const assigneeId = t.assignee ? userIds.get(t.assignee)! : null;
      const firstReply = t.messages.findIndex((m) => m.author !== "CUSTOMER" && !m.internal);
      const lastAt = hoursAgo(t.daysAgo, 3 - t.messages.length * 0.5);

      await prisma.ticket.create({
        data: {
          organizationId, number, subject: t.subject, status: t.status, priority: t.priority,
          customerId, assigneeId, needsHuman: t.needsHuman ?? false, createdAt,
          lastMessageAt: lastAt,
          firstResponseAt: firstReply >= 0 ? hoursAgo(t.daysAgo, 3 - (firstReply + 1) * 0.5) : null,
          resolvedAt: t.status === "RESOLVED" || t.status === "CLOSED" ? lastAt : null,
          closedAt: t.status === "CLOSED" ? lastAt : null,
          messages: {
            create: t.messages.map((m, i) => ({
              organizationId, authorType: m.author,
              authorId: m.author === "CUSTOMER" ? customerId : m.who ? userIds.get(m.who)! : null,
              body: m.body, isInternal: m.internal ?? false,
              createdAt: hoursAgo(t.daysAgo, 3 - i * 0.5),
            })),
          },
          events: {
            create: [
              { organizationId, type: "CREATED", actorId: customerId, createdAt },
              ...(assigneeId
                ? [{ organizationId, type: "ASSIGNED" as const, toValue: assigneeId, createdAt: hoursAgo(t.daysAgo, 2) }]
                : []),
              ...(t.needsHuman
                ? [{ organizationId, type: "AI_HANDOFF" as const, toValue: "not-answerable", createdAt: hoursAgo(t.daysAgo, 2) }]
                : []),
              ...(t.status !== "OPEN"
                ? [{ organizationId, type: "STATUS_CHANGED" as const, fromValue: "OPEN", toValue: t.status, actorId: assigneeId, createdAt: lastAt }]
                : []),
            ],
          },
        },
      });
    }
    if (slug === "acme-cloud") {
      const before = number;
      number = await seedHistory(prisma, organizationId, {
        customers: USERS.filter((u) => u.email.endsWith("@acme-customers.test")).map((u) => userIds.get(u.email)!),
        agents: ["agent@acme.test", "agent2@acme.test"].map((e) => userIds.get(e)!),
      }, number);
      console.log("History: %d past Acme conversations", number - before);
    }
    await prisma.organization.update({ where: { id: organizationId }, data: { ticketCounter: number } });
  }

  console.log("\nDemo accounts (password for all: %s)", DEMO_PASSWORD);
  console.table(USERS.map(({ email, role, org }) => ({ email, role, org })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
