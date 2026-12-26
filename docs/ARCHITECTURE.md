# TeamFlow — Architecture, Decisions & Interview Prep

## 1. System overview

```
Browser (React + TS + Tailwind)  ──REST + Socket.IO──▶  Node.js / Express API
                                                         ├── Auth & RBAC middleware
                                                         ├── Domain routes (projects, tasks, comments, AI)
                                                         ├── Socket.IO gateway (rooms + presence)
                                                         ├── Cache (TTL, stampede-safe)
                                                         └── Prisma ORM
                                                               ▼
                                                         PostgreSQL 16
                                                         Local/S3 file storage
                                                         Optional AI provider API
```

Monorepo layout:
- `apps/web` — Vite + React + Tailwind + Recharts + @dnd-kit
- `apps/api` — Express + Prisma + Socket.IO + Jest/Supertest
- `packages/shared` — Zod schemas & TypeScript DTOs shared by both apps (single source of truth)

## 2. Core flow: dragging a card

1. Client reorders optimistically using temporary positions → instant feedback.
2. Client sends `POST /projects/:id/tasks/:taskId/move` with `{ status, beforeTaskId, afterTaskId, version }`.
3. `authenticate` verifies JWT; `requireProjectAccess('MEMBER')` checks workspace/project role.
4. Inside a **Serializable transaction**, the server reads the target column, looks up neighbor positions, computes `keyBetween(before, after)`, and runs `updateMany({ where: { id, version }, data: { status, position, version: { increment: 1 } } })`.
5. `count === 0` → `409 TASK_CONFLICT` → client rolls back. Otherwise activity is logged, analytics cache invalidated, and `task:moved` is emitted to the project's Socket.IO room.
6. All other clients update in real time without polling.

## 3. Data model highlights

`User`, `RefreshToken` (family/reuse tracking), `Workspace`, `Membership`, `Project`, `ProjectMember`, `Task`, `Comment`, `Attachment`, `ActivityLog`, `Notification`, `Channel`, `Message`.

Composite indexes: `Task(projectId,status,position)`, `Task(projectId,status,updatedAt)`, `Task(projectId,dueDate)`, `Task(assigneeId,status)`, `ActivityLog(projectId,createdAt)`, `Membership(workspaceId,role)`.

## 4. Decisions & tradeoffs

| Decision | Why | Alternative / tradeoff |
|---|---|---|
| **Fractional indexing** (`position: string`) | O(1) write per drag; no renumbering siblings | Integer order is simpler but needs O(n) updates and lock contention |
| **Client sends neighbor IDs, server computes key** | Never trusts client-supplied order; authoritative under concurrency | Slightly more server work per move |
| **`version` optimistic concurrency** | Prevents silent lost updates; returns 409 | Pessimistic row locks reduce conflicts but hurt drag latency |
| **JWT access (15m) + rotating refresh cookie** | Short-lived access token, revocable session family, XSS-resistant refresh | Pure sessions simplify revocation but need server-side session store |
| **Socket.IO rooms per project** | Membership checked once on join; scoped broadcasts | Plain WebSockets need manual room/reconnect handling |
| **In-memory TTL cache** (15s analytics, prompt-hash AI) | Stampede-safe, zero infra, invalidated on mutations | Single-instance only → Redis for multi-replica deployment |
| **Local disk uploads with UUID names** | Simple dev/demo, MIME whitelist + path containment | S3 + presigned URLs for horizontally scaled production |
| **Provider-agnostic AI service + deterministic mock** | No vendor lock-in; demos/CI work without API key | Real LLM needed for highest-quality prose |
| **npm workspaces** | Zero extra build tooling; shared Zod contracts | Turborepo adds remote caching at the cost of config |

## 5. Scaling path (interview question: "100,000 concurrent users?")

1. Put the API behind a load balancer with **multiple replicas**; Socket.IO needs a Redis adapter for cross-instance room broadcasts.
2. Move cache and AI rate-limit windows to **Redis**; store refresh-token families in Postgres or Redis.
3. Move uploads to **S3/Cloudflare R2** with short-lived presigned URLs instead of proxying files through Node.
4. Partition hot tables by `workspaceId`/`projectId` if needed; add read replicas for analytics; precompute burndown/velocity into a rollup table or materialized view refreshed on task events.
5. Add a background job queue (BullMQ/SQS) for notifications & email digests so REST/Socket latency stays low.

## 6. Interview Q&A

**Q: How do two users moving the same card at once resolve?**
The `version` column is checked in `updateMany`. First writer wins; second gets `409 TASK_CONFLICT` and the client rolls back its optimistic move, then reloads authoritative state. Serializable isolation around position computation prevents two concurrent moves in the same column from picking identical fractional keys.

**Q: How do you prevent a user from reading another workspace's tasks?**
Every route uses `requireProjectAccess`/`requireWorkspaceRole`, which resolves the user's membership and role from the DB. Socket.IO runs the same check before `project:join`. Dedicated integration tests assert 403 on cross-workspace IDOR attempts for tasks, projects, members, chat, files, analytics, and AI.

**Q: What happens if the Socket.IO connection drops mid-edit?**
Socket.IO auto-reconnects with exponential backoff; on reconnect the client re-emits `project:join`, reloads board state via REST, and deduplicates incoming messages by ID. REST mutations are the source of truth, so no data is lost during disconnects.

**Q: Why PostgreSQL?**
Relational integrity for memberships, roles, and task relationships; JSONB for activity/notification metadata; `generate_series` and window-style aggregations for burndown/velocity; composite B-tree indexes for board ordering. Verified with `EXPLAIN ANALYZE` (see `docs/PERFORMANCE.md`).

**Q: How do you keep AI costs and latency bounded?**
Provider-agnostic adapter with 15s timeout, 12 req/min per-user sliding window, prompt-hash response cache, max token cap, Zod-validated JSON, and deterministic fallback on errors. Logs track provider, latency, and character counts without PII.

**Q: What would you improve next?**
Email verification/password reset, Redis-backed cache & socket adapter, S3 uploads, full status-history snapshots for exact burndown, and a proper LLM eval dataset with human-rated golden outputs.

## 7. Supporting docs
- `docs/TEAMFLOW_BLUEPRINT.md` — original roadmap & resume strategy
- `docs/PERFORMANCE.md` — indexes, EXPLAIN plans, load test results
- `docs/SECURITY.md` — controls, threat model, verification
- `docs/AI.md` — AI architecture, guardrails, eval harness
