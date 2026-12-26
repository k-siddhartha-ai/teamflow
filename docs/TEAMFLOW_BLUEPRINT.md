# TeamFlow — Project Blueprint & Build Plan

**Goal:** Build a full-stack project management platform that demonstrates the engineering depth expected of a senior/new-grad hire at top tech companies — not just another CRUD to-do app.

---

## 1. What TeamFlow Actually Is

TeamFlow is a **multi-workspace, real-time collaboration platform for software teams**. Think of it as a focused combination of Linear/Jira (issues & sprints), Slack (team communication), and Notion (docs/AI summaries), built by you from scratch.

A user logs in → belongs to one or more workspaces with a role → works on projects → moves tasks on a live Kanban board while teammates see changes instantly → gets notified → reviews analytics → asks AI for summaries, task breakdowns, and workload balancing.

### The 9 feature pillars

| # | Pillar | What a user experiences | Core engineering behind it |
|---|--------|------------------------|----------------------------|
| 1 | Auth & sessions | Register, login, logout, refresh, password reset | JWT access + rotating refresh tokens, Argon2/bcrypt hashing, secure cookies, rate limiting |
| 2 | RBAC & workspaces | Owner/Admin/Member/Viewer permissions per workspace & project | Role-permission matrix, server-side guards on every endpoint, tenant isolation |
| 3 | Projects & tasks | Create projects, tasks with status/priority/points/due dates, filters, search | Prisma schema, indexed queries, cursor pagination, Zod validation |
| 4 | Kanban board | Drag cards between columns; everyone sees it live | Optimistic UI, fractional/lexicographic ordering, Socket.IO broadcast, version-based conflict handling |
| 5 | Real-time collaboration | Presence avatars, live board changes, project chat, typing indicators | Socket.IO rooms + JWT-authenticated handshake, heartbeat/presence, room-level authorization |
| 6 | Notifications & activity | In-app alerts, mention notifications, activity timeline | Event-driven notification service, fan-out to in-app + email, mark-as-read |
| 7 | File sharing | Attach screenshots/specs to tasks and messages | Multipart upload, MIME/size checks, private storage with signed URLs, auth-gated download |
| 8 | Analytics | Burndown, velocity, cycle time, workload per member | SQL aggregations (`GROUP BY`, window functions), cached snapshots, charting |
| 9 | AI assistant | "Summarize this sprint", "Write a task description", "Balance the workload" | Provider abstraction (OpenAI-compatible), prompt templates, rate limits, caching, deterministic fallback |

### Cross-cutting concerns (these are what separate a student project from a production-grade one)
- **Type-safe contracts:** shared TypeScript/Zod schemas between frontend and backend.
- **Observability:** structured logs, request IDs, error tracking, health endpoint.
- **Security:** Helmet, CORS allowlist, input validation, SQL-injection-safe Prisma queries, IDOR checks.
- **Testing:** unit tests + integration tests with Supertest against a real test database.
- **Delivery:** Docker Compose for local dev, GitHub Actions CI, Vercel (web) + Render (API).

---

## 2. System Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  React + TypeScript + Tailwind (Vercel)                      │
│  ┌────────────┐ ┌────────────┐ ┌──────────────┐ ┌─────────┐  │
│  │ Auth/UI    │ │ Kanban DnD │ │ Chat/Notifs  │ │ Charts  │  │
│  └─────┬──────┘ └─────┬──────┘ └──────┬───────┘ └────┬────┘  │
│        │ REST         │ REST + Socket.IO │             │      │
└────────┼──────────────┼──────────────────┼─────────────┼──────┘
         │              │                  │             │
┌────────▼──────────────▼──────────────────▼─────────────▼──────┐
│  Node.js / Express API (Render / Docker)                      │
│  ┌─────────┐ ┌──────────┐ ┌───────────┐ ┌─────────┐ ┌───────┐ │
│  │ Auth &  │ │ Domain   │ │ Socket.IO │ │ Notify  │ │  AI   │ │
│  │ RBAC    │ │ Services │ │ Gateway   │ │ Service │ │Service│ │
│  └────┬────┘ └────┬─────┘ └─────┬─────┘ └────┬────┘ └───┬───┘ │
│       │           │             │            │           │     │
│  ┌────▼───────────▼─────────────▼────────────▼───────────▼───┐ │
│  │ Prisma ORM · Zod · Pino · Rate limiter · Cache layer       │ │
│  └────┬──────────────────────────────────────────┬───────────┘ │
└───────┼──────────────────────────────────────────┼─────────────┘
        │                                          │
  ┌─────▼──────┐   ┌───────────┐   ┌────────────▼───────────┐
  │ PostgreSQL │   │ Object    │   │ AI Provider API        │
  │ (Prisma)   │   │ Storage   │   │ (+ deterministic mock) │
  └────────────┘   └───────────┘   └────────────────────────┘
```

### Data model (core entities)

```
User ──< Membership >── Workspace ──< Project ──< Task
  │                        │              │          │
  │                        │              │          ├──< Comment
  │                        │              │          ├──< Attachment
  │                        │              │          └──< ActivityLog
  │                        │              └──< ProjectMember
  │                        └──< Channel ──< Message
  └──< Notification ──< (target: User)
```

Key fields to design deliberately:
- `User`: id, email (unique), passwordHash, name, avatarUrl, emailVerifiedAt, createdAt
- `Workspace` / `Project`: slug, ownerId, settings JSON
- `Membership` / `ProjectMember`: (userId, workspaceId) unique, `role` enum
- `Task`: projectId, title, description, status enum, priority enum, assigneeId, reporterId, storyPoints, dueDate, `position` (fractional index string), `version` (optimistic concurrency), parentTaskId (subtasks)
- `Comment`, `ActivityLog` (actor, action, entityId, metadata JSON), `Notification` (userId, type, readAt, payload), `Attachment` (uploaderId, url, mimeType, size)
- **Indexes:** `(projectId, status, position)`, `(assigneeId, status)`, `(workspaceId, createdAt)`, `(userId, readAt)` — mention these in your resume and design doc.

### Key technical decisions worth defending in interviews
1. **Why fractional indexing (`position: "a0"`, `"a0V"`) instead of integer `order`?** Moving a card doesn't require renumbering every sibling; O(1) write, no lock contention when two people drag concurrently.
2. **Why `version` on Task?** Optimistic concurrency: if two clients edit the same task, the stale one gets a `409 Conflict` instead of silently overwriting.
3. **Why JWT access + rotating refresh tokens?** Short-lived access tokens limit damage from leakage; refresh rotation + token family revocation detects replay. (Alternative: httpOnly session cookies — discuss tradeoff.)
4. **Why Socket.IO rooms per project?** Authorization is checked once on join; broadcasts are scoped to members of that project only; no leaking cross-tenant events.
5. **Why a provider abstraction for AI?** Avoid vendor lock-in, enable a deterministic mock for tests/demos with no API key, and allow caching + rate limiting + prompt versioning in one place.

---

## 3. Step-by-Step Build Plan

Each phase ends with a **working, demoable increment** and a **resume bullet** you can honestly claim.

### Phase 0 — Foundations & Design (1–2 days)
- Monorepo with npm workspaces: `apps/web`, `apps/api`, `packages/shared`
- `docker-compose.yml` (PostgreSQL + optional Redis), `.env.example`, ESLint/Prettier/TS config
- Prisma schema + initial migration + seed script with realistic demo data
- GitHub Actions CI: typecheck → lint → test → build
- **Done when:** `docker compose up -d && npm run dev` starts both apps and the API connects to Postgres.
- **Why it matters:** Shows you can set up a reproducible dev environment — a real engineering signal.

### Phase 1 — Authentication & RBAC (3–4 days)
- Register/login/logout/refresh/forgot-password with Zod-validated inputs
- Password hashing (Argon2 or bcrypt), JWT access token + rotating refresh token in httpOnly cookie
- Workspace membership + role-based middleware (`requireRole('ADMIN')`, `requireProjectAccess`)
- Integration tests for unauthorized access, cross-tenant IDOR attempts, expired tokens
- **Done when:** Two seeded users with different roles get visibly different permissions, and tests prove a Member cannot delete a project.
- **Resume bullet:** *"Implemented JWT auth with refresh-token rotation and workspace/project RBAC; prevented cross-tenant access with 20+ integration tests."*

### Phase 2 — Projects, Tasks & Kanban (4–5 days)
- Project + Task CRUD, filters, search, pagination, subtasks, labels
- Drag-and-drop Kanban (`@dnd-kit/core` + `@dnd-kit/sortable`) with fractional ordering
- Optimistic updates on the client, `version`-checked PATCH on the server, rollback on 409
- Activity log written for every mutation
- **Done when:** You can create a project, add tasks, drag them between columns, reload, and the order persists.
- **Resume bullet:** *"Built a drag-and-drop Kanban board using fractional indexing and optimistic concurrency, eliminating reorder contention and enabling instant UI feedback."*

### Phase 3 — Real-Time Collaboration (4–5 days)
- Socket.IO server with JWT auth in handshake, project-scoped rooms
- Events: `task:created/updated/moved/deleted`, `presence:update`, `typing`, `message:new`
- Client presence indicators (who is viewing the board), live cursors or active-card highlight
- Reconnection handling + event deduplication on client
- **Done when:** Open two browser windows as two users; moving a card in one updates the other within ~100ms, and both see each other's presence.
- **Resume bullet:** *"Added Socket.IO real-time sync with JWT-authenticated project rooms, presence, and optimistic conflict resolution across concurrent clients."*

### Phase 4 — Comments, Notifications & Files (4 days)
- Threaded comments with `@mention` parsing → creates notifications
- Notification center (unread badge, mark read, Socket.IO push) + optional email digest
- File upload to S3-compatible storage (or local disk in dev), signed download URLs, size/MIME limits, auth-gated access
- **Done when:** Mentioning a teammate in a comment triggers a live notification for them; attaching a file to a task works end-to-end.
- **Resume bullet:** *"Built an event-driven notification pipeline and secure file attachment flow with auth-gated signed URLs."*

### Phase 5 — Analytics & Performance (3–4 days)
- Aggregation endpoints: sprint burndown, team velocity, cycle time, workload by assignee, completion trend
- DB indexes + `EXPLAIN ANALYZE` verification; cache hot dashboard queries; avoid N+1 with Prisma `include`/batched queries
- Charts with Recharts; date-range filtering
- Load test (k6 or Artillery) on board + analytics endpoints; record real p95 latency
- **Done when:** Dashboard renders from realistic seeded data in <300ms and you have measured p95 numbers.
- **Resume bullet:** *"Designed indexed SQL aggregations and caching for analytics dashboards; reduced p95 dashboard latency from Xms to Yms (measured with k6)."* ← fill in real numbers.

### Phase 6 — AI Features, Done Properly (4 days)
- AI service abstraction with OpenAI-compatible provider + mock fallback for dev/test/demo
- Features: project/sprint summary, task description + subtask breakdown, workload rebalancing suggestions using real task points & member capacity
- Prompt templates versioned in code, structured JSON output validated by Zod
- Rate limiting per user, response caching by input hash, timeout + graceful degradation, cost tracking in logs
- A small eval script with ~10 golden inputs to check output quality/regressions
- **Done when:** Clicking "Summarize sprint" produces a grounded summary from actual tasks; with no API key set, the app still demos cleanly via mock.
- **Resume bullet:** *"Integrated LLM-powered sprint summaries, task breakdown, and workload optimization behind a provider-agnostic service with caching, rate limiting, schema validation, and eval tests."*

### Phase 7 — Hardening, Testing & Observability (4–5 days)
- Test pyramid: unit tests (services/utils), integration tests (Supertest + real Postgres), socket tests
- Security checklist: helmet, strict CORS, rate limits, password reset token expiry, no PII in logs, dependency audit
- Structured logging (Pino), request correlation IDs, `/health` and `/metrics` endpoints
- Error boundary + friendly empty/loading/error states on frontend
- Target ≥80% coverage on critical services (auth, RBAC, task mutations)
- **Done when:** `npm test` passes in CI with coverage report; `npm audit` clean.
- **Resume bullet:** *"Established CI with automated typecheck, lint, and 80%+ integration test coverage across auth, permissions, and real-time mutations."*

### Phase 8 — Deployment, Docs & Portfolio Packaging (2–3 days)
- Deploy API to Render (Postgres + Docker), web to Vercel; configure env vars & CORS
- README with architecture diagram, feature GIFs/screenshots, local setup, API docs
- `docs/ARCHITECTURE.md` with decisions & tradeoffs, `docs/API.md` (or OpenAPI spec)
- Seed a convincing demo workspace (2 teams, 3 projects, 40 tasks, activity history) + demo credentials
- **Done when:** A recruiter can click a live link, log in with one button, and explore a populated board in 30 seconds.
- **Resume bullet:** *"Deployed full-stack app with Docker, CI/CD, and a seeded demo environment used by X users / handling Y concurrent sockets."* ← only claim real numbers.

**Estimated effort:** ~3–4 weeks full-time, ~6–8 weeks alongside classes.

---

## 4. How to Make It Stand Out to Top Companies

A generic "project manager clone" gets filtered out. These are the differentiators that give you interview talking points:

1. **Solve a genuinely hard concurrency problem well.** Fractional indexing + optimistic version checks + Socket.IO broadcast + client reconciliation is a real system-design story. Write it up in `docs/ARCHITECTURE.md` and be ready to whiteboard it.
2. **Prove tenant isolation.** Write explicit security tests that attempt cross-workspace access on every resource. This shows security mindset, not just feature checklist completion.
3. **Measure, don't guess.** Include actual k6 load-test results, Lighthouse score, bundle size, test coverage, and DB query plans in your README. Real numbers beat adjectives.
4. **Treat AI as an engineering problem, not a magic call.** Provider abstraction, schema-validated structured output, prompt versioning, caching, rate limiting, graceful fallback, and evals. This is exactly how AI features are built in production.
5. **End-to-end type safety.** Shared Zod schemas generating/validating API contracts across web and API. Shows you care about maintainability at scale.
6. **Write the "tradeoffs" section.** Every decision has an alternative (Socket.IO vs SSE/WebSockets, JWT vs sessions, Postgres vs NoSQL, fractional index vs integer order). Interviewers love candidates who can explain *why not*.

### What hiring managers will probe (prepare answers early)
- "How do two users moving the same card at once resolve?"
- "How do you prevent a user from reading another workspace's tasks?"
- "What happens when the Socket.IO connection drops mid-edit?"
- "Why Postgres? How did you index the board query?"
- "How do you keep AI costs and latency bounded?"
- "What would you change if this had 100,000 concurrent users?"

---

## 5. Resume Positioning

**Project title:** TeamFlow — Real-Time AI-Powered Project Management Platform

**Stack line:** TypeScript · React · Tailwind CSS · Node.js · Express · PostgreSQL · Prisma · Socket.IO · Docker · Jest/Supertest

**Bullet template (fill in measured values only):**
- Architected a multi-workspace project management platform with JWT refresh-token rotation and role-based access control across 4 permission levels.
- Built a real-time Kanban board with drag-and-drop, fractional indexing, and optimistic concurrency, syncing changes via authenticated Socket.IO rooms.
- Designed indexed PostgreSQL queries and cached aggregations for sprint velocity, burndown, and workload analytics; improved p95 latency by __%.
- Integrated LLM-powered sprint summaries, task breakdowns, and workload balancing via a provider-agnostic service with prompt versioning, caching, and eval tests.
- Containerized services with Docker Compose and deployed via CI/CD (GitHub Actions, Render, Vercel) with __% integration test coverage.

**Portfolio checklist:**
- [ ] Live demo URL + one-click demo login
- [ ] README with architecture diagram, screenshots/GIFs, and setup steps
- [ ] Architecture & tradeoffs doc
- [ ] Clean GitHub history (meaningful commits per phase, no `final-final-v2`)
- [ ] No hardcoded secrets; `.env.example` documented

---

## 6. Recommended Next Step

Start with **Phase 0**: scaffold the monorepo, Prisma schema, Docker Compose, and CI skeleton — then build phase by phase, verifying each increment runs before moving on.

When we start coding, three choices to confirm:
1. **Database locally:** Docker PostgreSQL (recommended, matches your stack) vs hosted Postgres URL.
2. **AI provider:** OpenAI-compatible endpoint via env var + deterministic mock fallback (recommended) vs a specific vendor SDK.
3. **Repo setup:** npm workspaces (simplest) vs Turborepo (more tooling, better caching).
