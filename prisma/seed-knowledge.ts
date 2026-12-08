/**
 * Demo knowledge base, written to match the seeded tickets so the AI (Phase 5)
 * has real answers for some questions and honestly lacks others (Okta SSO
 * details are deliberately missing, so that ticket still hands off).
 *
 * Indexed during seeding when an embedding provider is configured
 * (GEMINI_API_KEY, or AI_PROVIDER=offline); otherwise stored as
 * "not indexed" with a Retry button in the app.
 */
import { createHash } from "node:crypto";
import type { PrismaClient } from "../src/generated/prisma/client";
import { createEmbeddingProvider, toVectorLiteral } from "../src/lib/ai/embeddings";
import { chunkDocument } from "../src/lib/knowledge/chunker";

export const KNOWLEDGE: Record<string, { title: string; uploader: string; body: string }[]> = {
  "acme-cloud": [
    {
      title: "Account access and password resets",
      uploader: "admin@acme.test",
      body: `## Resetting your password

Go to the sign-in page and choose **Forgot password**. Enter the email address on your Acme Cloud account and we'll send a reset link that works for 30 minutes. Each new request cancels the previous link, so always use the most recent email.

## The reset email didn't arrive

Reset emails come from no-reply@acme.example and usually arrive within two minutes.

- Check your spam, junk and "Promotions" folders.
- Company email filters sometimes hold messages from new senders. Ask your IT team to allow no-reply@acme.example.
- Make sure you're using the address on the account. If your company uses single sign-on (SSO), you sign in through your identity provider and Acme Cloud passwords don't apply.

If none of that works, reply to your support conversation and an agent can confirm the address on file and send a reset manually.

## Two-factor authentication

Owners can require two-factor authentication for everyone in a workspace under **Settings → Security**. If you lose your authenticator device, use one of your backup codes to sign in, then set up a new device. Without backup codes, a workspace owner must reset your two-factor setup.`,
    },
    {
      title: "Billing, invoices and refunds",
      uploader: "owner@acme.test",
      body: `## Plans and billing cycle

Acme Cloud bills per workspace on the 1st of each month. Starter is $29 per month, Business is $99 per month and Enterprise is priced per contract. Upgrades take effect immediately and are prorated; downgrades take effect at the next billing date.

## Duplicate or incorrect charges

If you see the same invoice charged twice, don't dispute it with your bank first: a chargeback freezes the workspace while it's investigated. Contact support instead. We confirm the duplicate with our payment processor and refund it in full, usually the same business day.

## Refunds

Refunds go back to the original payment method. Card refunds take 5 to 10 business days to appear on your statement, depending on your bank. We refund unused time when you cancel an annual plan within 30 days of renewal. Monthly plans are not refunded for partial months.

## Invoices

Owners and admins can download every invoice as a PDF from **Settings → Billing**. To change the billing email or add a VAT or GST number to future invoices, update the billing details on the same page. Past invoices can be reissued with the new details on request.`,
    },
    {
      title: "API rate limits",
      uploader: "admin@acme.test",
      body: `## Limits by plan

The REST API allows 100 requests per minute per API key on Business and 30 per minute on Starter. Limits are counted per key, not per workspace, so splitting traffic across keys raises your total.

## Bursts and the 429 response

Limits are enforced with a sliding one-second window as well as the per-minute total: no more than 10 requests in any single second. Sending 40 requests in one burst returns 429 Too Many Requests even though you're under 100 per minute.

Every response includes X-RateLimit-Remaining and X-RateLimit-Reset headers. When you receive a 429, wait for the number of seconds in the Retry-After header, then retry with exponential backoff.

## Debugging unexpected 429s

Send us the X-Request-Id header from a failing response. With it we can see exactly which limit was hit and which key made the call. A common cause is a retry loop without backoff that multiplies traffic after the first failure.`,
    },
    {
      title: "Webhooks: delivery and signature verification",
      uploader: "agent@acme.test",
      body: `## How delivery works

Webhooks are sent as HTTPS POST requests with a JSON body. Your endpoint must respond with a 2xx status within 10 seconds. Failed deliveries are retried up to 8 times over 24 hours with increasing delays.

## Verifying signatures

Every request has an X-Acme-Signature header: an HMAC-SHA256 of the raw request body, using your endpoint's signing secret, encoded as hex.

Compute the HMAC over the raw bytes exactly as received, before any JSON parsing. Most frameworks re-serialize parsed JSON with different spacing or key order, and the signature then never matches. In Express, use express.raw({ type: "application/json" }) on the webhook route.

Compare signatures with a constant-time comparison, and reject requests whose X-Acme-Timestamp is more than five minutes old to block replays.

## Rotating the signing secret

Rotating a secret in **Settings → Webhooks** keeps the old secret valid for 24 hours, so you can deploy the new one without dropping events.`,
    },
    {
      title: "Exporting your data",
      uploader: "agent@acme.test",
      body: `## CSV export

Owners and admins can export projects, users and usage as CSV from **Settings → Data → Export**. Exports include everything up to the moment you start them and are emailed as a download link that stays valid for 7 days.

## Full account export

For a complete export including file attachments, request a full export from the same page. It's prepared within 24 hours and delivered as a ZIP archive.`,
    },
  ],
  globex: [
    {
      title: "Returns and exchanges",
      uploader: "owner@globex.test",
      body: `## Return window

Unworn items can be returned within 30 days of delivery for a full refund. Sale items can be exchanged but not refunded.

## How to return

Start a return from **Orders → Return items**. Print the prepaid label and drop the parcel at any partner courier. Refunds are issued to the original payment method within 5 business days of the parcel reaching our warehouse.`,
    },
  ],
};

export async function seedKnowledge(
  prisma: PrismaClient,
  orgIds: Map<string, string>,
  userIds: Map<string, string>,
): Promise<string> {
  const provider = createEmbeddingProvider({
    provider: process.env.AI_PROVIDER === "offline" ? "offline" : "gemini",
    apiKey: process.env.GEMINI_API_KEY || undefined,
    model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
  });

  for (const [slug, articles] of Object.entries(KNOWLEDGE)) {
    const organizationId = orgIds.get(slug)!;
    for (const article of articles) {
      const markdown = `# ${article.title}\n\n${article.body}\n`;
      const bytes = new TextEncoder().encode(markdown);
      const chunks = chunkDocument([{ text: markdown }], "markdown");
      const document = await prisma.document.create({
        data: {
          organizationId,
          title: article.title,
          fileName: `${article.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`,
          mimeType: "text/markdown",
          sizeBytes: bytes.byteLength,
          contentHash: createHash("sha256").update(bytes).digest("hex"),
          status: "PROCESSING",
          chunkCount: chunks.length,
          uploadedById: userIds.get(article.uploader) ?? null,
          chunks: {
            create: chunks.map((c) => ({
              organizationId, index: c.index, content: c.content, heading: c.heading,
              pageNumber: c.pageNumber, tokenEstimate: c.tokenEstimate,
            })),
          },
        },
        select: { id: true, chunks: { orderBy: { index: "asc" }, select: { id: true, content: true, heading: true } } },
      });

      if (!provider) {
        await prisma.document.update({
          where: { id: document.id },
          data: { status: "FAILED", error: "Not indexed yet: add GEMINI_API_KEY to the server's environment, then retry." },
        });
        continue;
      }
      try {
        const vectors = await provider.embed(
          document.chunks.map((c) => ({ title: article.title, text: c.heading ? `${c.heading}\n\n${c.content}` : c.content })),
          "document",
        );
        for (const [i, chunk] of document.chunks.entries()) {
          await prisma.$executeRaw`UPDATE "DocumentChunk" SET "embedding" = ${toVectorLiteral(vectors[i])}::vector WHERE "id" = ${chunk.id}`;
        }
        await prisma.document.update({ where: { id: document.id }, data: { status: "READY", embeddingModel: provider.id } });
      } catch (error) {
        await prisma.document.update({
          where: { id: document.id },
          data: { status: "FAILED", error: error instanceof Error ? error.message : "Indexing failed." },
        });
      }
    }
  }
  return provider ? `indexed with ${provider.id}` : "stored without embeddings (no GEMINI_API_KEY)";
}
