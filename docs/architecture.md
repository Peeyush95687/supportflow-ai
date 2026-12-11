# Architecture

SupportFlow AI is one Next.js application deployed as serverless functions,
backed by one Postgres database. There is no separate API server, queue, cache
or vector database: Postgres holds the relational data, the embeddings
(pgvector), the rate-limit counters and the audit log.

See [database.md](database.md) for the data model.

## System overview

```mermaid
flowchart LR
  subgraph Browser
    Staff["Staff dashboard<br/>(owner, admin, agent)"]
    Customer["Customer portal<br/>(/support)"]
  end

  subgraph Vercel["Vercel (serverless functions)"]
    Proxy["proxy.ts<br/>signed-out redirect only"]
    Pages["Server Components<br/>pages"]
    Actions["Server Actions<br/>forms"]
    API["Route Handlers<br/>/api/*"]
    Tenant["lib/tenant + lib/auth<br/>session → membership → role"]
    Services["services/*<br/>business logic + transactions"]
    After["after() background work<br/>AI replies, document indexing"]
  end

  subgraph Neon["Neon Postgres"]
    Tables[("Relational tables<br/>tenants, tickets, messages,<br/>audit log, rate limits")]
    Vectors[("DocumentChunk.embedding<br/>pgvector(768)")]
  end

  Gemini["Google Gemini API<br/>chat + gemini-embedding-001"]

  Staff & Customer --> Proxy --> Pages
  Staff & Customer --> Actions
  Staff & Customer -- "fetch, polling /api/updates every 10 s" --> API
  Pages & Actions & API --> Tenant --> Services
  Services --> Tables
  Services --> Vectors
  Actions & API --> After
  After --> Services
  After --> Gemini
```

**Layers, and the rule for each:**

| Layer | Folder | Rule |
|---|---|---|
| UI | `src/app`, `src/components` | Renders data; never queries the database. |
| Entry points | `src/app/api/**/route.ts`, `src/actions` | Validate input with Zod, resolve the tenant, call one service. Thin. |
| Tenant + auth | `src/lib/tenant`, `src/lib/auth` | The only place that turns a session into a `TenantContext` (user, organization, role). |
| Services | `src/services` | Business rules, permission checks, transactions, audit log. Take a `TenantContext`, never an `organizationId` from the request. |
| Pure logic | `src/lib/tickets`, `src/lib/knowledge`, `src/lib/ai/answer.ts`, `src/lib/auth/permissions.ts` | No I/O; covered by unit tests. |
| Data | `src/lib/db`, `prisma/` | Prisma client with the Neon driver (WebSocket) on Vercel, `pg` locally. |

## Request lifecycle

Every authenticated request goes through the same steps, whether it is a page,
a server action or an API call:

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as Route handler / action
  participant T as resolveTenant()
  participant S as Service
  participant DB as Postgres

  B->>R: request + session cookie (+ active-workspace cookie)
  R->>R: Zod-validate body and params
  R->>T: who is this?
  T->>DB: Membership for (session user, preferred workspace)
  DB-->>T: role, or nothing
  T-->>R: TenantContext, or 401 / redirect
  R->>S: call with TenantContext
  S->>S: can(role, permission)? else 403
  S->>DB: queries scoped by ctx.organizationId (transaction where needed)
  DB-->>S: rows, or none (other tenant's id: 404)
  S-->>R: result
  R-->>B: { data } or { error: { code, message } }
```

The workspace cookie is only a preference. It counts only if the user has a
`Membership` row for that organization, and roles are read from the database on
every request, so a removed member loses access on their next request.

## AI answer pipeline (RAG)

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer
  participant A as createTicket / reply action
  participant BG as after(): respondToCustomer
  participant DB as Postgres + pgvector
  participant G as Gemini

  C->>A: question
  A->>DB: ticket + message (one transaction)
  A-->>C: redirect to the conversation (page polls)
  A->>BG: runs after the response is sent
  BG->>DB: rate-limit check (20 answers / min / workspace)
  BG->>G: embed question
  BG->>DB: cosine search WHERE organizationId = ticket's org
  alt no passage above the relevance threshold
    BG->>DB: handoff message, needsHuman, notify staff
  else passages found
    BG->>G: numbered passages + rules, JSON reply
    BG->>BG: validate JSON, drop citations to passages not given
    alt valid answer with citations
      BG->>DB: lock ticket, check nothing changed, save answer + sources
    else no valid citation / error / blocked
      BG->>DB: handoff
    end
  end
```

Why it is safe:

- **Tenant isolation is in SQL, not the prompt.** The vector search's `WHERE`
  clause filters by the ticket's organization; the model never sees other
  workspaces' text.
- **Sources come from the database.** Source cards are built from the
  retrieved rows, not from model text, so a citation can't be invented.
- **Prompt injection** is contained: customer text is passed as data, the
  output must be JSON matching a schema, and the worst a successful injection
  can do is answer from the workspace's own passages or hand off.
- **No race with people.** Before saving, the responder locks the ticket and
  drops its draft if an agent took over or replied, or the customer wrote
  again in the meantime.

Retrieval is an exact cosine scan over the workspace's chunks (no ANN index).
That is accurate and fast enough for a knowledge base of a few thousand
passages per workspace; an HNSW index is the next step for larger ones.

## Free-tier choices

| Need | Usual choice | Here | Why |
|---|---|---|---|
| Realtime | WebSocket server | Poll `/api/updates` every 10 s in visible tabs | Vercel functions can't hold connections; the endpoint returns a small fingerprint, so idle polls are one cheap query. |
| Background jobs | Queue + worker | `after()` from `next/server` | Runs in the same function after the response; failures are recorded and retryable. |
| Rate limiting | Redis | Fixed-window counter in Postgres (one upsert) | No extra service. |
| File storage | S3 / Blob | Parse uploads in memory, keep only text + chunks | Vercel's filesystem isn't persistent; the original file isn't needed for answers. |
| Vector DB | Pinecone etc. | pgvector in the same Postgres | Tenant filter and similarity in one query. |
| Email | Transactional email API | Copyable one-time invite link | No free email provider in the stack. |

## Testing

| Suite | Runs against | Covers |
|---|---|---|
| Unit (`tests/unit`, Vitest) | Pure functions | Permissions, ticket workflow, chunking, extraction, answer validation, analytics maths, redirects, validation |
| Integration (`tests/integration`, Vitest) | A running server + seeded database | Cross-tenant access on every endpoint, role limits, invitations, knowledge isolation, AI answers and handoff, live updates |
| Browser (`tests/e2e`, Playwright) | A running server, desktop + mobile | Sign-in flows, the customer → AI → agent journey, internal-note privacy, cross-tenant URLs, no horizontal overflow or console errors on every main page |

CI (`.github/workflows/ci.yml`) runs all three against a throwaway pgvector
Postgres with `AI_PROVIDER=offline`, so it needs no secrets.
