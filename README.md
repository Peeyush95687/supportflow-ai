# SupportFlow AI

AI-powered, multi-tenant customer support platform. Companies get isolated
workspaces with ticketing, team roles, a customer chat widget, and an AI agent
that answers from the company's own documents (RAG) and hands off to a human
when it doesn't know.

> **Status:** Phase 6 of 7 complete. Workspaces, roles and tenant isolation;
> the ticket workflow (inbox, assignment, internal notes, activity history,
> customer portal); a knowledge base (PDF/Markdown upload, chunking, pgvector
> search); the AI assistant (grounded answers with citations, human handoff,
> customer feedback); and analytics, notifications and live updates. All
> covered by security tests.
> See [Roadmap](#roadmap).

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript strict | Server Components + Route Handlers keep business logic server-side |
| UI | Tailwind CSS 4, shadcn/ui (Radix), Lucide | Accessible primitives, owned component code |
| Database | PostgreSQL on Neon (serverless), Prisma 7 | Relational tenancy, transactions, foreign keys |
| Vector search | pgvector in the same Postgres | No separate vector DB; tenant filter and similarity in one query |
| Auth | Auth.js v5 (credentials, JWT sessions) | |
| AI | Google Gemini (`@google/genai`) — chat + `gemini-embedding-001` | Free tier available |
| Validation | Zod 4 | Env, request bodies, route params |
| Tests | Vitest, Playwright | |
| Hosting | Vercel + Neon free tiers | |

### Why PostgreSQL instead of MongoDB?

Multi-tenancy is relational: a user belongs to many organizations with a
different role in each, tickets reference customers and assignees, and deleting
an organization must remove everything it owns. Postgres enforces those rules
with foreign keys, unique constraints and cascades instead of application code,
gives real transactions for "create ticket + first message + activity event",
and with pgvector can do semantic search in the same query that enforces the
tenant filter.

## Getting started

### Prerequisites

- Node.js 20.19+ or 22.12+ (Prisma 7 requirement)
- A free [Neon](https://neon.tech) account

### 1. Install

```bash
git clone <your-repo-url> supportflow-ai
cd supportflow-ai
npm install          # also runs `prisma generate`
cp .env.example .env
```

### 2. Create the Neon database

1. Sign in at <https://console.neon.tech> → **New project**. Pick the region
   closest to your Vercel region (e.g. AWS `ap-southeast-1` Singapore for India,
   or `us-east-1` to match Vercel's default `iad1`).
2. On the project dashboard click **Connect**.
3. With **Connection pooling ON**, copy the string → `DATABASE_URL` in `.env`.
   Its host contains `-pooler`.
4. Toggle **Connection pooling OFF**, copy again → `DIRECT_URL`.
5. Generate an auth secret and put it in `AUTH_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

Nothing needs to be enabled by hand: the first migration runs
`CREATE EXTENSION IF NOT EXISTS vector`, and Neon allows pgvector on every plan.

### 3. Migrate, seed, run

```bash
npm run db:deploy    # apply migrations
npm run ai:check     # optional: verifies GEMINI_API_KEY and the models it can use
npm run db:seed      # demo tenants, users, tickets, knowledge base
npm run dev
```

Check <http://localhost:3000/api/health>. Expected:

```json
{ "status": "ok", "database": "up", "latencyMs": 42 }
```

### Local database without Neon (optional)

Prisma ships a local Postgres (with pgvector) that needs no Docker:

```bash
npx prisma dev -n supportflow --detach   # prints a postgres://localhost URL
```

Put that URL in both `DATABASE_URL` and `DIRECT_URL`, then run the commands
above. `src/lib/db/create-client.ts` picks the `pg` driver automatically for
non-Neon hosts.

## Security model

- **Authentication:** Auth.js v5 credentials provider with bcrypt (cost 12)
  and JWT sessions in an HttpOnly, SameSite=Lax cookie. Logins are rate-limited
  per email, and unknown emails take as long to reject as wrong passwords.
- **Tenant resolution** happens in one place, [`src/lib/tenant/context.ts`](src/lib/tenant/context.ts).
  The active workspace cookie is only a preference: it is honoured only when
  the signed-in user has a `Membership` row for that organization. Services
  receive a `TenantContext` and never take an `organizationId` from the request.
- **Roles are read from the database on every request**, not stored in the
  token, so removing someone or changing their role takes effect immediately.
- **RBAC** lives in [`src/lib/auth/permissions.ts`](src/lib/auth/permissions.ts) as pure
  functions. Admins can manage agents and customers but can't create admins
  or owners, nobody can change their own role, and the last owner can't leave
  (enforced under a row lock).
- **Other tenants' records return 404, not 403**, so IDs can't be probed.
- **Invitations** store only a SHA-256 of the token, work once, expire after
  7 days and only for the invited email.
- **`proxy.ts` is a UX redirect only.** Every page, route handler and server
  action re-checks the session and membership itself.
- **Audit log** entries are written in the same transaction as the change.
- **Customers only ever see their own tickets.** Internal notes and the
  activity history are excluded in the query itself (not hidden in the UI), and
  that includes list previews, search and unread counts.
- **Ticket numbers** are per workspace (#0001, #0002, ...) and come from an
  atomic counter increment in the same transaction that creates the ticket, so
  concurrent creates never collide.
- **Ticket status rules** (a customer reply reopens a ticket, closed tickets
  take no replies, resolved/closed timestamps) are pure functions in
  [`src/lib/tickets/workflow.ts`](src/lib/tickets/workflow.ts), unit-tested on their own.

## API

JSON in, `{ "data": ... }` or `{ "error": { "code", "message" } }` out. Every
route resolves the tenant from the session; none accepts an organization ID.

| Method and path | Who | What |
|---|---|---|
| `GET /api/tickets` | everyone | List. Filters: `status` (comma list), `priority`, `assignee=me|unassigned|<id>`, `needsHuman`, `archived`, `q`, `page` |
| `POST /api/tickets` | everyone | Open a ticket. Staff pass `customerId` to open one for a customer |
| `GET /api/tickets/:id` | everyone | Ticket, conversation and (staff) activity history |
| `PATCH /api/tickets/:id` | staff | Subject, status, priority |
| `DELETE /api/tickets/:id` | owner, admin | Archive; `POST /api/tickets/:id/restore` undoes it |
| `POST /api/tickets/:id/assign` | staff | `{ assigneeId }` (a staff member, or `null`) |
| `POST /api/tickets/:id/takeover` | staff | Take a handed-off ticket from the AI |
| `GET|POST /api/tickets/:id/messages` | everyone | Read or reply; staff may send `internal: true` notes |
| `POST /api/tickets/:id/read` | everyone | Mark the other side's messages read |
| `POST /api/tickets/:id/messages/:messageId/feedback` | the ticket's customer | `{ rating: "HELPFUL" \| "NOT_HELPFUL" }` on an AI answer: resolves, or hands off |
| `GET\|POST /api/knowledge/documents` | staff / owner, admin | List; upload (multipart `file` + optional `title`; PDF, .md, .txt up to 4 MB) |
| `GET\|DELETE /api/knowledge/documents/:id` | staff / owner, admin | Document and its passages; delete |
| `POST /api/knowledge/documents/:id/reindex` | owner, admin | Retry a failed document, or re-embed with the current model |
| `POST /api/knowledge/articles` | owner, admin | `{ title, body }` in Markdown, indexed like an upload |
| `POST /api/knowledge/search` | staff | `{ query, limit? }`: the passages the AI would read |
| `GET /api/analytics?days=7|30|90` | staff | Volume by day, assistant-only share, median reply times, ratings, handoff reasons, knowledge gaps |
| `GET /api/notifications` | everyone | The caller's latest notifications in the active workspace, plus the unread count |
| `POST /api/notifications/read` | everyone | `{ ids }` or `{ all: true }`; only ever touches the caller's own |
| `GET /api/updates` | everyone | `{ cursor, unread }`: changes when anything the caller can see changes |
| `/api/members`, `/api/invitations`, `/api/organizations` | varies | Team, invitations and workspaces |

## How the AI works

1. **Upload.** A PDF, Markdown or text file is checked by content (not just
   extension), text is extracted (PDFs page by page, with
   [unpdf](https://github.com/unjs/unpdf)) and split into passages of about
   400 tokens. Splits follow paragraphs, sentences and Markdown sections, with a
   little overlap, and every passage records its section and page. This all
   happens in the request, so a scanned or password-protected PDF is rejected
   with a clear message.
2. **Index.** After the response is sent (`after()` from `next/server`),
   passages are embedded with `gemini-embedding-001` at 768 dimensions and
   stored in a pgvector column. Failures are recorded on the document, with a
   Retry button.
3. **Retrieve.** When a customer writes, their message (plus the subject, on
   the first message) is embedded and compared by cosine similarity against
   **only their workspace's passages**. Passages below a relevance threshold
   are dropped. If nothing is left, the ticket goes to a person.
4. **Answer.** Gemini gets numbered passages and strict rules: answer only from
   them, cite each one used, say when they don't answer the question, and treat
   the customer's text as data, not instructions. It replies in JSON.
5. **Check.** The server validates that JSON. Citations to passages it wasn't
   given are removed; an answer with no valid citation, malformed output or a
   safety block becomes a handoff. The source cards shown to customers are
   built from the retrieved passages in the database, never from model text.
6. **Hand off.** "I need a person", an unanswerable question, an AI error or
   a rate limit marks the ticket *Needs a person* and notifies the team. Once
   an agent takes over or replies, the AI stops answering that ticket.

Run `npm run ai:check` after setting `GEMINI_API_KEY`. It lists the models
your key can use, then tests one embedding and two answers (one the passage
covers, one it doesn't) through the same code the app uses. If the database
was seeded before the key was set, run `npm run knowledge:reindex` to embed
the existing documents without resetting tickets or users.

**Without a key:** set `AI_PROVIDER=offline` to run everything with keyless
stand-ins: word-matching search and answers that quote the best passage. The
tests use this mode. It's clearly labelled in the UI and never switches on by
itself.

## Analytics and live updates

**Analytics** (`/analytics`, all staff) answers the questions a support lead
asks about an AI assistant:

- **How much does it handle alone?** A conversation counts as "assistant only"
  when the AI replied and nobody had to step in: no handoff, no takeover, not
  flagged for a person. One SQL expression drives both the headline rate and
  the daily chart, so they can't disagree.
- **How fast are replies?** Median time to the first reply (assistant or
  person), and median wait for a person on the conversations people handled.
- **Do customers trust it?** The share of answers customers rated helpful.
- **Why does it hand off, and what should we write next?** Handoff reasons,
  and the questions the knowledge base didn't cover, grouped so a question
  asked seven times shows up once, with its count.

The chart is plain SVG and HTML: no chart library, readable with arrow keys,
and every value is also in a table view. Its two colours were checked for
colour-blind separation. Days are UTC.

**Live updates without websockets.** Vercel's free tier can't hold long-lived
connections, so open pages poll `/api/updates` every 10 seconds, only while
the tab is visible, and check again the moment it comes back into view. The
endpoint returns a fingerprint of the tickets, messages and notifications the
caller can see (customers: their own tickets, never internal notes). The page
re-renders only when it changes. Idle tabs cost one small query per poll, and
errors back off to once a minute. Moving to server-sent events or a hosted
pub/sub service later only means replacing `LiveUpdatesProvider`.

**Notifications.** The bell in the sidebar (or mobile header) shows
assignments, replies and AI handoffs for the active workspace, updates live,
and marks items read when opened.

## Demo accounts

Password for every account: `Demo@12345`

| Email | Role | Workspace |
|---|---|---|
| owner@acme.test | OWNER | Acme Cloud |
| admin@acme.test | ADMIN | Acme Cloud |
| agent@acme.test | AGENT | Acme Cloud |
| agent2@acme.test | AGENT | Acme Cloud |
| customer@acme.test | CUSTOMER | Acme Cloud |
| customer2@acme.test | CUSTOMER | Acme Cloud |
| owner@globex.test | OWNER | Globex Retail |
| agent@globex.test | AGENT | Globex Retail |
| customer@globex.test | CUSTOMER | Globex Retail |

Two tenants exist on purpose: the security tests sign in as Globex users and
try to read Acme data. Acme also gets 30 days of generated history (about 70
past conversations from four extra customers, `*@acme-customers.test`), so
the analytics page has real data to show. It's deterministic: every
`db:seed` produces the same numbers.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `start` | Production build / serve |
| `npm run typecheck` | Generate route types, then `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:integration` | Security and AI tests against a running server (set `TEST_BASE_URL`) |
| `npm run ai:check` | Verify the Gemini key, available models, embeddings and answers |
| `npm run knowledge:reindex` | Embed knowledge documents not yet indexed with the current model (keeps all other data) |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Create + apply a migration in development |
| `npm run db:deploy` | Apply pending migrations (CI / production) |
| `npm run db:seed` | Re-create demo data (idempotent) |
| `npm run db:studio` | Browse the database |
| `npm run db:status` | Show migration status |

## Project structure

```
prisma/
  schema.prisma          data model — see docs/database.md
  migrations/            SQL migrations (first one enables pgvector)
  seed.ts                demo tenants
prisma.config.ts         Prisma CLI config (uses DIRECT_URL)
src/
  app/                   routes: (auth), dashboard, inbox, tickets, knowledge,
                         team, settings, widget-demo, api/
  components/            ui/ (shadcn), plus one folder per feature
  lib/
    env.ts               Zod-validated server env (server-only)
    db/                  Prisma client + adapter selection
    auth/ tenant/ ai/ validation/   (Phases 2–5)
  services/              business logic; route handlers stay thin
  generated/prisma/      generated client (gitignored)
tests/                   Vitest + Playwright (Phase 7)
docs/                    architecture and database notes
```

UI components never query the database. Route handlers and server actions
validate input, resolve the tenant from the session, then call a service.

## Running the security tests

```bash
# Offline AI, so the suite needs no API key and gives the same results every run
AI_PROVIDER=offline npm run db:seed
npm run build && AI_PROVIDER=offline npm start
# in another terminal:
TEST_BASE_URL=http://localhost:3000 npm run test:integration
```

The suite signs in as real demo users and tries to cross tenants: forged
workspace cookies, other tenants' member and invitation IDs, privilege
escalation, last-owner removal, accepting someone else's invite, and
non-JSON (CSRF-style) requests. The ticket suite checks every ticket endpoint
across tenants, customers reading each other's tickets or internal notes,
role limits (agents can't archive, customers can't assign or change tickets),
assigning to customers or outsiders, the reply workflow, and five concurrent
creates getting consecutive numbers. The knowledge suite checks that one
workspace's search never returns another's passages, role limits on uploads,
file-type spoofing, duplicate files, cross-site uploads and real PDF extraction.
The AI suite opens real tickets and waits for the background responder: answers
cite only the customer's own workspace, unanswerable questions hand off and
notify staff, only the ticket's customer can rate an answer, and the AI stays
quiet after a takeover, after an agent replies, or when switched off.
Everything the suites create is deleted afterwards.

## Free-tier limits (honest version)

- **Neon Free:** limited storage and compute hours per month; the database
  scales to zero when idle, so the first request after a pause is slower
  (cold start). Fine for a demo, not for production traffic.
- **Vercel Hobby:** request bodies are capped at 4.5 MB, so uploads are limited
  to 4 MB. Functions have time limits, which bounds how large a document can be
  embedded in one request. Hobby is for non-commercial use.
- **Gemini free tier:** per-minute and per-day request quotas. The app limits AI
  answers per workspace (20 a minute) and searches per user, retries rate-limited
  calls with backoff, and hands the ticket to a person when the quota runs out.
- **Invitations aren't emailed:** there is no free email provider in the
  stack, so the inviter copies the one-time link and sends it.
- **No websockets:** live updates poll every 10 seconds in visible tabs
  instead (see [Analytics and live updates](#analytics-and-live-updates)).
- **No file storage service:** uploaded files are parsed in memory; only the
  extracted text and chunks are stored in Postgres. The original file is not kept.

## Roadmap

- [x] **Phase 1** — setup, schema, migrations, seed
- [x] **Phase 2** — Auth.js, organizations, memberships, RBAC, tenant guards
- [x] **Phase 3** — tickets, assignment, conversations, activity history
- [x] **Phase 4** — knowledge base upload, extraction, chunking, embeddings
- [x] **Phase 5** — Gemini RAG answers, citations, human handoff
- [x] **Phase 6** — analytics, notifications, live updates, polish
- [ ] **Phase 7** — unit, integration and cross-tenant security tests; deploy
