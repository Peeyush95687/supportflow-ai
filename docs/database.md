# Database design

Source of truth: [`prisma/schema.prisma`](../prisma/schema.prisma).

## Entity relationships

```mermaid
erDiagram
  User ||--o{ Membership : has
  Organization ||--o{ Membership : has
  Organization ||--o{ Invitation : issues
  Organization ||--o{ Ticket : owns
  User ||--o{ Ticket : "is customer of"
  User |o--o{ Ticket : "is assigned"
  Ticket ||--o{ Message : contains
  Ticket ||--o{ TicketEvent : records
  Organization ||--o{ Document : owns
  Document ||--o{ DocumentChunk : "split into"
  Message ||--o{ AiFeedback : rated
  Organization ||--o{ AuditLog : logs
  User ||--o{ Notification : receives
```

## Tenancy rules

1. **Membership is the tenant boundary.** A `User` has no role of its own. Their
   role in a workspace lives on `Membership(userId, organizationId, role)`,
   unique per pair. The same person can own one workspace and be a customer of
   another.
2. **Every tenant-owned table has `organizationId`**, including children such as
   `Message`, `TicketEvent` and `DocumentChunk` that could reach it through a
   parent. That redundancy is deliberate:
   - every query filters by tenant directly, with no join to forget;
   - vector search on `DocumentChunk` can filter by tenant in the same SQL
     statement as the similarity ranking;
   - every tenant-scoped index starts with `organizationId`.
3. **`organizationId` never comes from the client.** The server resolves it from
   the session's active membership (Phase 2, `lib/tenant`).

## Important relationships and delete behavior

| Relationship | On delete | Reason |
|---|---|---|
| Organization → all tenant data | Cascade | Deleting a workspace removes everything it owns |
| User → Membership | Cascade | Removing a user removes their access |
| Ticket.customer → User | **Restrict** | Can't delete a user who still has tickets; history must survive |
| Ticket.assignee → User | SetNull | Ticket returns to the unassigned queue |
| Message.author, TicketEvent.actor, AuditLog.actor → User | SetNull | Keep the history, drop the link |
| Ticket → Message, TicketEvent | Cascade | They have no meaning without the ticket |
| Document → DocumentChunk | Cascade | Deleting a document removes its embeddings |

## Notable constraints and indexes

- `Ticket @@unique([organizationId, number])`: per-tenant ticket numbers
  (#1, #2…) incremented from `Organization.ticketCounter` inside the create
  transaction.
- `Document @@unique([organizationId, contentHash])`: the same file can't be
  ingested twice into one workspace, but two workspaces can upload the same file.
- `Invitation.tokenHash`: only a SHA-256 of the invite token is stored, so a
  database leak doesn't expose usable invite links.
- `AiFeedback @@unique([messageId, userId])`: one rating per user per AI answer.
- Inbox index `Ticket(organizationId, status, lastMessageAt)` matches the
  default inbox query: filter by tenant and status, sort by recent activity.

## Vector search

- `DocumentChunk.embedding` is `vector(768)`, declared in Prisma as
  `Unsupported("vector(768)")`. Prisma creates the column but can't read or
  write it, so embedding writes and similarity search use parameterized
  `$queryRaw` that always includes `WHERE "organizationId" = $1`.
- **768 dimensions:** `gemini-embedding-001` supports reduced output sizes
  (Matryoshka). 768 keeps storage around 4× smaller than 3072 with a small
  quality loss.
- **No ANN index yet:** retrieval is an exact cosine-distance scan over one
  tenant's chunks, narrowed by the `organizationId` B-tree index. At
  portfolio scale (thousands of chunks per tenant) this takes milliseconds and
  has perfect recall. HNSW indexes lose recall under selective `WHERE` filters,
  and Prisma can't describe them, so they would show up as schema drift. Adding
  one is a documented scale-up step.

## Rate limiting without Redis

`RateLimitBucket(key, windowStart, count)` is a fixed-window counter updated
with a single atomic `INSERT … ON CONFLICT DO UPDATE`. It's slower than Redis
but needs no extra service and is plenty for this traffic.
