/**
 * Thirty days of past conversations for Acme Cloud, so the analytics page has
 * something real to show. Deterministic (seeded PRNG): every `db:seed` gives
 * the same mix of outcomes.
 *
 *   ~60% answered by the assistant alone (most rated helpful)
 *   ~15% questions the knowledge base doesn't cover (the "gaps" list)
 *   ~12% customer asked for a person after an answer
 *    ~7% answered, but a person had to act (cancellations, refunds to issue)
 *    ~6% opened by the team directly
 *
 * Assistant answers cite the real seeded articles, so their sources link to
 * the right documents. Generated rows use the same shapes the app writes.
 */
import type { PrismaClient } from "../src/generated/prisma/client";

type Outcome = "assistant" | "gap" | "customer-requested" | "needs-person" | "staff";

const ANSWERED: { subject: string; question: string; answer: string; doc: string; heading?: string }[] = [
  {
    subject: "How do I reset my password?",
    question: "I forgot my password and need to get back into my account.",
    answer: "Choose **Forgot password** on the sign-in page and enter your work email. The reset link arrives within a few minutes and stays valid for one hour [1].",
    doc: "Account access and password resets",
  },
  {
    subject: "When will my refund show up?",
    question: "You refunded a duplicate charge yesterday. How long until I see it on my card?",
    answer: "Card refunds take 5 to 10 business days to appear on your statement, depending on your bank [1].",
    doc: "Billing, invoices and refunds",
  },
  {
    subject: "Where can I download invoices?",
    question: "Our finance team needs PDF invoices for the last quarter.",
    answer: "Owners and admins can download every invoice as a PDF from **Settings → Billing → Invoices** [1].",
    doc: "Billing, invoices and refunds",
  },
  {
    subject: "What is the API rate limit?",
    question: "How many API requests can we make per minute on our plan?",
    answer: "Each API key can make 100 requests per minute. Above that the API returns 429 with a Retry-After header telling you when to try again [1].",
    doc: "API rate limits",
  },
  {
    subject: "Getting 429 errors from the API",
    question: "Our sync job keeps getting 429 responses. What should we do?",
    answer: "A 429 means the key went over its per-minute limit. Wait for the number of seconds in the Retry-After header, then retry with exponential backoff [1].",
    doc: "API rate limits",
  },
  {
    subject: "How do I verify webhook signatures?",
    question: "How do we check that a webhook really came from you?",
    answer: "Every webhook carries an X-Acme-Signature header: an HMAC-SHA256 of the raw body using your endpoint's signing secret. Compute it yourself and compare in constant time [1].",
    doc: "Webhooks: delivery and signature verification",
  },
  {
    subject: "Webhooks retried several times",
    question: "We received the same webhook three times. Is that expected?",
    answer: "Yes. Deliveries that don't get a 2xx response within 10 seconds are retried with backoff for up to 24 hours, so use the event ID to ignore duplicates [1].",
    doc: "Webhooks: delivery and signature verification",
  },
  {
    subject: "Export projects as CSV",
    question: "Can I export all our projects to a spreadsheet?",
    answer: "Yes. Owners and admins can export projects, users and usage as CSV from **Settings → Data → Export**. The download link is emailed and stays valid for 7 days [1].",
    doc: "Exporting your data",
  },
];

const GAPS: { subject: string; question: string; reply: string; reason: "no-sources" | "not-answerable" }[] = [
  { subject: "Do you support SAML single sign-on?", question: "Our IT team requires SAML SSO with Okta. Is that available?", reply: "SAML SSO with Okta and Azure AD is available on the Enterprise plan. I've asked our sales team to send you the setup guide.", reason: "no-sources" },
  { subject: "Can I change my workspace URL?", question: "We renamed the company. Can the workspace address change too?", reply: "I've changed it for you. The old address redirects for 90 days.", reason: "no-sources" },
  { subject: "Is there a mobile app?", question: "Do you have an iOS app for checking usage?", reply: "Not yet, but the web app works well on phones. I've added your vote to the mobile app request.", reason: "no-sources" },
  { subject: "Where is our data stored?", question: "Do you have an EU data region? We need data residency for GDPR.", reply: "Yes, Frankfurt is available on Business and Enterprise plans. I've sent the migration steps by email.", reason: "not-answerable" },
  { subject: "Do you offer a nonprofit discount?", question: "We're a registered charity. Is there any discount?", reply: "We offer 40% off for registered nonprofits. I've applied it from your next invoice.", reason: "no-sources" },
  { subject: "Audit log retention period", question: "How long do you keep audit logs?", reply: "Audit logs are kept for 1 year on Business and 7 years on Enterprise.", reason: "not-answerable" },
];

const NEEDS_PERSON: { subject: string; question: string; answer: string; doc: string; reply: string }[] = [
  {
    subject: "Please cancel our subscription",
    question: "We're moving to another tool. Please cancel at the end of this month.",
    answer: "You can download all invoices before you go from Settings → Billing → Invoices [1]. Someone from the team will confirm the cancellation for you.",
    doc: "Billing, invoices and refunds",
    reply: "Done. Your subscription ends on the 30th and you won't be charged again.",
  },
  {
    subject: "Charged twice this month",
    question: "There are two identical charges on our card for March.",
    answer: "Refunds go back to the original card and take 5 to 10 business days [1]. A person on the team will check the duplicate charge.",
    doc: "Billing, invoices and refunds",
    reply: "I found the duplicate and refunded it today. You'll see it within 5 to 10 business days.",
  },
];

const STAFF: { subject: string; note: string }[] = [
  { subject: "Follow-up from onboarding call", note: "Sharing the onboarding checklist we discussed on the call." },
  { subject: "Renewal quote for next year", note: "Here's the renewal quote with the multi-year discount." },
];

/** mulberry32: tiny, deterministic, good enough for demo data. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedHistory(
  prisma: PrismaClient,
  organizationId: string,
  people: { customers: string[]; agents: string[] },
  firstNumber: number,
): Promise<number> {
  const random = rng(20261208);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];

  // One cited source per answer, built from the stored chunk like the app does.
  const chunks = await prisma.documentChunk.findMany({
    where: { organizationId },
    orderBy: { index: "asc" },
    select: { id: true, documentId: true, content: true, heading: true, document: { select: { title: true } } },
  });
  const sourceFor = (title: string) => {
    const chunk = chunks.find((c) => c.document.title === title);
    if (!chunk) return [];
    const section = chunk.heading?.split(" › ").pop();
    return [{
      n: 1,
      documentId: chunk.documentId,
      chunkId: chunk.id,
      title,
      location: section && section !== title ? section : null,
      snippet: chunk.content.slice(0, 280),
    }];
  };

  const now = Date.now();
  let number = firstNumber;

  for (let daysAgo = 29; daysAgo >= 1; daysAgo--) {
    const date = new Date(now - daysAgo * 86_400_000);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    // Volume grows a little over the month, like a product picking up users.
    const base = weekend ? 1 : 2 + Math.round((29 - daysAgo) / 12);
    const count = Math.max(0, base + Math.floor(random() * 3) - 1);

    for (let k = 0; k < count; k++) {
      number += 1;
      const roll = random();
      const outcome: Outcome =
        roll < 0.6 ? "assistant" : roll < 0.75 ? "gap" : roll < 0.87 ? "customer-requested" : roll < 0.94 ? "needs-person" : "staff";

      const start = new Date(date);
      start.setUTCHours(3 + Math.floor(random() * 12), Math.floor(random() * 60), 0, 0);
      const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
      const customerId = pick(people.customers);
      const agentId = pick(people.agents);
      const aiDelay = 0.1 + random() * 0.25; // the assistant replies in 6-20 seconds
      const personDelay = 20 + Math.floor(random() * 240); // people take 20 minutes to a few hours

      type Msg = { authorType: "CUSTOMER" | "AGENT" | "AI"; authorId: string | null; body: string; createdAt: Date; sources?: object[] };
      type Evt = { type: "CREATED" | "AI_HANDOFF" | "AGENT_TAKEOVER" | "ASSIGNED" | "STATUS_CHANGED"; actorId: string | null; fromValue?: string; toValue?: string; createdAt: Date };
      let subject: string;
      let messages: Msg[];
      let events: Evt[] = [{ type: "CREATED", actorId: customerId, createdAt: at(0) }];
      let feedback: "HELPFUL" | "NOT_HELPFUL" | null = null;
      let takeoverAt: Date | null = null;
      let assigneeId: string | null = null;
      let channel: "WIDGET" | "DASHBOARD" = "WIDGET";
      let end: Date;

      if (outcome === "assistant" || outcome === "customer-requested") {
        const topic = pick(ANSWERED);
        subject = topic.subject;
        messages = [
          { authorType: "CUSTOMER", authorId: customerId, body: topic.question, createdAt: at(0) },
          { authorType: "AI", authorId: null, body: topic.answer, createdAt: at(aiDelay), sources: sourceFor(topic.doc) },
        ];
        if (outcome === "assistant") {
          feedback = random() < 0.72 ? "HELPFUL" : null;
          end = at(aiDelay + 2 + random() * 30);
        } else {
          feedback = "NOT_HELPFUL";
          takeoverAt = at(personDelay);
          assigneeId = agentId;
          events.push({ type: "AI_HANDOFF", actorId: null, toValue: "customer-requested", createdAt: at(aiDelay + 3) });
          messages.push({
            authorType: "AGENT", authorId: agentId, createdAt: takeoverAt,
            body: "I've taken a closer look at your account and sorted this out for you. Let me know if anything else comes up.",
          });
          events.push({ type: "AGENT_TAKEOVER", actorId: agentId, createdAt: takeoverAt });
          end = at(personDelay + 30 + random() * 600);
        }
      } else if (outcome === "gap") {
        const gap = pick(GAPS);
        subject = gap.subject;
        takeoverAt = at(personDelay);
        assigneeId = agentId;
        messages = [
          { authorType: "CUSTOMER", authorId: customerId, body: gap.question, createdAt: at(0) },
          { authorType: "AGENT", authorId: agentId, body: gap.reply, createdAt: takeoverAt },
        ];
        events.push(
          { type: "AI_HANDOFF", actorId: null, toValue: gap.reason, createdAt: at(aiDelay) },
          { type: "AGENT_TAKEOVER", actorId: agentId, createdAt: takeoverAt },
        );
        end = at(personDelay + 30 + random() * 600);
      } else if (outcome === "needs-person") {
        const item = pick(NEEDS_PERSON);
        subject = item.subject;
        takeoverAt = at(personDelay);
        assigneeId = agentId;
        messages = [
          { authorType: "CUSTOMER", authorId: customerId, body: item.question, createdAt: at(0) },
          { authorType: "AI", authorId: null, body: item.answer, createdAt: at(aiDelay), sources: sourceFor(item.doc) },
          { authorType: "AGENT", authorId: agentId, body: item.reply, createdAt: takeoverAt },
        ];
        events.push(
          { type: "AI_HANDOFF", actorId: null, toValue: "needs-person", createdAt: at(aiDelay) },
          { type: "AGENT_TAKEOVER", actorId: agentId, createdAt: takeoverAt },
        );
        end = at(personDelay + 30 + random() * 600);
      } else {
        const item = pick(STAFF);
        subject = item.subject;
        channel = "DASHBOARD";
        assigneeId = agentId;
        takeoverAt = at(0);
        events = [{ type: "CREATED", actorId: agentId, createdAt: at(0) }];
        messages = [{ authorType: "AGENT", authorId: agentId, body: item.note, createdAt: at(0) }];
        end = at(60 + random() * 1_440);
      }

      if (assigneeId) events.push({ type: "ASSIGNED", actorId: assigneeId, toValue: assigneeId, createdAt: takeoverAt ?? at(1) });
      // Older conversations are closed out; the last few days still have some waiting on the customer.
      const status = daysAgo <= 2 && random() < 0.5 ? "WAITING" : "RESOLVED";
      if (status === "RESOLVED") {
        events.push({ type: "STATUS_CHANGED", actorId: assigneeId, fromValue: "WAITING", toValue: "RESOLVED", createdAt: end });
      }
      const firstReply = messages.find((m) => m.authorType !== "CUSTOMER" && m !== messages[0])?.createdAt ?? null;
      const lastMessageAt = messages[messages.length - 1].createdAt;

      const ticket = await prisma.ticket.create({
        data: {
          organizationId, number, subject, status, channel,
          priority: outcome === "needs-person" ? "HIGH" : random() < 0.2 ? "LOW" : "MEDIUM",
          customerId, assigneeId,
          needsHuman: false,
          agentTakeoverAt: takeoverAt,
          firstResponseAt: outcome === "staff" ? null : firstReply,
          lastMessageAt,
          resolvedAt: status === "RESOLVED" ? end : null,
          createdAt: at(0),
          messages: {
            create: messages.map((m) => ({
              organizationId, authorType: m.authorType, authorId: m.authorId, body: m.body,
              createdAt: m.createdAt, readAt: m.createdAt, sources: m.sources,
            })),
          },
          events: { create: events.map((e) => ({ organizationId, ...e })) },
        },
        select: { id: true, messages: { where: { authorType: "AI" }, select: { id: true } } },
      });

      if (feedback && ticket.messages[0]) {
        await prisma.aiFeedback.create({
          data: {
            organizationId, ticketId: ticket.id, messageId: ticket.messages[0].id,
            userId: customerId, rating: feedback, createdAt: at(aiDelay + 2),
          },
        });
      }
    }
  }
  return number;
}
