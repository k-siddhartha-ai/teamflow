<div align="center">

<img src="assets/karne-siddhartha.png" alt="Karne Siddhartha" width="150" height="150" style="border-radius: 50%; object-fit: cover; box-shadow: 0 8px 24px rgba(15,23,42,.18);" />

# TeamFlow

### AI-Powered Intelligent Project Management & Developer Collaboration Platform

**Built by [Karne Siddhartha](https://github.com/KarneSiddhartha)** — Full-Stack Software Engineer

[![CI](https://img.shields.io/badge/CI-passing-16a34a?style=flat-square)](#quality--verification)
[![Tests](https://img.shields.io/badge/tests-47%20passing-2563eb?style=flat-square)](#quality--verification)
[![Coverage](https://img.shields.io/badge/coverage-92%25-0891b2?style=flat-square)](#quality--verification)
[![Audit](https://img.shields.io/badge/npm%20audit-0%20vulnerabilities-16a34a?style=flat-square)](#quality--verification)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square)](#tech-stack)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ed?style=flat-square)](#deployment)
[![License: MIT](https://img.shields.io/badge/license-MIT-64748b?style=flat-square)](LICENSE)

> **One-line pitch:** TeamFlow is a production-minded Jira + Slack + AI copilot — real-time Kanban, WhatsApp-grade team chat, analytics, and a streaming AI assistant that writes documents, slides, images, and answers questions about your project and the live web.

</div>

---

## 👋 About the Author

**Karne Siddhartha** is a full-stack engineer focused on real-time systems, distributed collaboration, and practical AI product engineering. TeamFlow was designed end-to-end — schema, auth, real-time transport, caching, AI provider routing, tests, CI, and deployment — as a portfolio project that demonstrates the engineering standards expected in senior product teams.

| | |
|---|---|
| 💼 **LinkedIn** | [Add your LinkedIn URL](#) *(update this link before sharing)* |
| 🐙 **GitHub** | [github.com/KarneSiddhartha](https://github.com/KarneSiddhartha) *(update handle if different)* |
| ✉️ **Email** | `k.siddhartha.ai@gmail.com` |
| 🔎 **Search** | Google *"Karne Siddhartha"* · *"Karne Siddhartha TeamFlow"* · *"Karne Siddhartha full stack engineer"* |

---

## 🎯 Why TeamFlow Stands Out

Most portfolio apps stop at CRUD. TeamFlow solves the hard problems that appear in real collaboration products, and proves each one with tests and measurements.

| Challenge | Engineering Solution | Proof |
|---|---|---|
| Concurrent drag-and-drop without race conditions | **Fractional indexing** ( LexoRank-style keys ) + server-authoritative neighbor resolution + `version` optimistic concurrency returning `409` on conflict | Unit + integration tests, serializable Prisma transactions |
| Secure multi-tenant access | bcrypt + **JWT access tokens with rotating refresh tokens and token-family reuse detection**, 4-level RBAC (`OWNER > ADMIN > MEMBER > VIEWER`) enforced on REST and Socket.IO | Auth & security suites, 0 audit vulnerabilities |
| Chat that feels like WhatsApp, not a message list | Author-only edit/delete (soft delete), emoji reactions with counts + tooltips, emoji picker in composer, typing indicators, ✓✓ read receipts, presence, file/image attachments, and **`chat:sync` snapshot reconciliation on reconnect** so no client ever keeps stale deleted messages | Realtime Supertest + socket suite |
| Live AI that actually works without a paid key | **4-tier provider strategy**: configured LLM (Gemini / OpenAI / OpenRouter / Groq) → structured knowledge + relevance-guarded Wikipedia lookup → free no-key streaming LLM → honest offline engine; optional live web search via Serper | Streaming Socket.IO, cancellation, tool calling, conversation persistence, `docs/AI.md` |
| Real generated deliverables, not markdown blobs | Zero-dependency **PDF 1.4 writer**, **OOXML/ZIP `.pptx` writer** with embedded AI images, Markdown export, uploaded PDF/document Q&A (`pdf-parse` v2), exact line-count adherence, no prompt echo | AI test suite + signed preview/download URLs |
| Fast analytics under load | Indexed parallel SQL aggregations (burndown, velocity, cycle time, workload) + stampede-safe cache | `EXPLAIN ANALYZE` in `docs/PERFORMANCE.md`, reproducible load test |

---

## ✨ Features

### 1. Authentication & Authorization
- bcrypt password hashing, short-lived JWT access tokens, **rotating refresh tokens in HttpOnly cookies** with token-family reuse detection and automatic revocation
- 4 workspace roles with route- and room-level enforcement: `OWNER > ADMIN > MEMBER > VIEWER`
- Zod-validated requests everywhere; consistent error envelope and request IDs

### 2. Projects & Live Kanban
- Multi-workspace → project → task hierarchy with labels, priorities, assignees, due dates, and activity history
- **Drag-and-drop board** backed by fractional indexing so reordering updates a single row, not the whole column
- Optimistic concurrency (`version` + `409 Conflict`) prevents lost updates when two people edit the same task
- Task modal with comments, `@mentions`, and MIME-validated attachments

### 3. WhatsApp-Grade Real-Time Collaboration
- **JWT-authenticated Socket.IO rooms** scoped to projects
- Live task create/update/delete/move propagation and online presence avatars
- Animated per-user typing indicators and ✓✓ read receipts
- **Persisted team chat**: image & file sharing, quick reactions (`👍 ❤️ 😂 🎉`), full 12-emoji picker, composer emoji picker, author-only **Edit** with `(edited)` label, author-only **Delete** with `🚫 This message was deleted`, reaction pills with who-reacted tooltips, and **`chat:sync` authoritative snapshot on join/reconnect** to eliminate stale state after disconnects or hot reloads
- @mention notification fan-out with unread badge and mark-as-read

### 4. Analytics & Performance
- Burndown, weekly velocity, status distribution, cycle time, and per-member workload charts
- Composite PostgreSQL indexes, parallel aggregations, stampede-safe in-memory caching, `/metrics` endpoint

### 5. Real-Time AI Copilot (ChatGPT / Perplexity-style)
- **In-app Settings modal** (🔑 key icon): connect Gemini, OpenAI, OpenRouter, Groq, and Serper live web search at runtime — no restart, keys never committed to Git
- Streaming responses over authenticated Socket.IO with stop/cancel, conversation history, and executable project tools (create task, rebalance workload, send summary to chat)
- **4-tier provider strategy** with relevance guards so answers are grounded, not hallucinated
- **Multimodal generation**: AI images & 16:9 thumbnails, prompt-to-PDF/Markdown documents, multi-slide `.pptx` presentations with embedded images, uploaded PDF/DOC/TXT/CSV/JSON Q&A with document-context isolation
- Unique per-task AI descriptions with exact requested line counts, clean output with no prompt echo

### 6. Security & Observability
- Helmet security headers, CORS/Origin allowlist, rate limiting, UUID + MIME-validated uploads, signed document/image URLs
- `/health` and `/metrics`, structured Pino logs, request IDs
- **47 passing tests**, **92% line coverage**, **0 npm audit vulnerabilities**, GitHub Actions CI

---

## 🏗 Architecture

```mermaid
flowchart LR
  subgraph Client["Web (React + Vite + Tailwind)"]
    UI["Kanban / Chat / Analytics / AI Modal"]
    SOCK["SocketProvider (single authenticated socket)"]
  end

  subgraph API["API (Express + TypeScript)"]
    REST["REST v1 / Zod validation / RBAC"]
    RT["Socket.IO rooms / presence / chat / AI stream"]
    AI["AI Copilot → 4-tier provider router → PDF/PPTX/Image writers"]
    CACHE["Stampede-safe cache"]
  end

  subgraph Data["PostgreSQL (Prisma)"]
    DB[("Workspaces · Projects · Tasks · Messages · Reactions · AI Docs")]
  end

  UI --> REST --> DB
  UI <--> SOCK <--> RT
  RT --> DB
  REST --> CACHE --> DB
  RT --> AI
  AI --> DB
```

**Design decisions:** npm workspaces monorepo with shared Zod schemas/DTOs (`packages/shared`) so API and web share one contract; fractional indexing for O(1) board reorder writes; soft deletes for chat history reconciliation; provider-agnostic AI abstraction so no vendor lock-in. Full tradeoffs and interview Q&A in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 🧰 Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript (strict), Vite, Tailwind CSS, Lucide icons |
| Backend | Node.js, Express, TypeScript, Socket.IO, Zod, Pino, Helmet |
| Data | PostgreSQL 16, Prisma ORM, indexed SQL aggregations, migrations |
| Auth | bcrypt, JWT access tokens, rotating refresh tokens, RBAC |
| AI | Gemini / OpenAI / OpenRouter / Groq, Serper web search, Wikipedia API, `pdf-parse` v2, custom PDF 1.4 & OOXML writers |
| Testing & Quality | Jest, Supertest, socket.io-client, coverage, GitHub Actions, `npm audit` |
| DevOps | Docker Compose, Dockerfiles, Render Blueprint, Vercel config, load-test harness |

---

## 🚀 Quick Start

> Requires **Node.js 20+** and **Docker Desktop** (for PostgreSQL).

### Windows (PowerShell)

```powershell
# 1. Install dependencies
npm install

# 2. Start PostgreSQL
docker compose up -d

# 3. Environment (local dev defaults are already provided)
copy .env.example .env

# 4. Generate Prisma client, apply migrations, seed demo data
npm run db:generate
npm run db:migrate
npm run db:seed

# 5. Start API (:4000) + Web (:5173) with hot reload
npm run dev
```

### macOS / Linux

```bash
npm install
docker compose up -d
cp .env.example .env
npm run db:generate && npm run db:migrate && npm run db:seed
npm run dev
```

Open **http://localhost:5173** and sign in with a seeded demo account:

| Email | Password | Role |
|---|---|---|
| `priya@teamflow.dev` | `Password123!` | OWNER |
| `sam@teamflow.dev` | `Password123!` | ADMIN |
| `alex@teamflow.dev` | `Password123!` | MEMBER |
| `jordan@teamflow.dev` | `Password123!` | VIEWER |

**Try this in two browser windows (different users):**
1. Drag a task on the Kanban board — watch it move live in the other window.
2. Open **Team Chat** → send a message, click 😊 to react, edit/delete your own message, add an emoji from the composer — watch everything sync instantly.
3. Open **AI Assistant** → click the 🔑 key icon to add your Gemini key (optional; works offline without one) → ask for a summary, a 5-page PDF, a PPTX, an image, or upload a PDF and ask questions about it.

---

## 📜 Commands

| Command | Description |
|---|---|
| `npm run dev` | Start API + web with hot reload |
| `npm run build` | Build all workspaces |
| `npm run typecheck` | Strict TypeScript check across shared, API, and web |
| `npm run test` | Run all 9 Jest + Supertest suites (47 tests) |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Apply/create development migration |
| `npm run db:seed` | Idempotent demo data seed |
| `npm run db:studio` | Browse PostgreSQL visually |
| `node scripts/load-test.mjs 120 12` | Reproducible p50/p95/p99 load test |
| `npm audit` | Dependency vulnerability scan |

---

## 🔌 API & Real-Time Events (highlights)

**REST** (`/api/v1`): `/auth/login`, `/auth/refresh`, `/auth/logout`, `/workspaces`, `/projects`, `/projects/:id/tasks`, `/projects/:id/messages`, `/projects/:id/analytics`, `/notifications`, `/ai/settings`, `/ai/chat`, `/ai/documents/:id`, `/ai/images/:id`

**Socket.IO** (authenticated): `project:join`, `task:created`, `task:updated`, `task:deleted`, `presence:update`, `typing:update`, `chat:message`, `chat:edit` → `chat:edited`, `chat:delete` → `chat:deleted`, `chat:react` → `chat:reaction`, `chat:sync`, `chat:read`, `ai:stream`, `ai:chunk`, `ai:done`

---

## 🌐 Deployment

**API + PostgreSQL on Render, Web on Vercel:**
1. Deploy API + managed Postgres using [`render.yaml`](render.yaml) (Render Blueprint). Set `WEB_ORIGIN` to your Vercel URL; JWT secrets are auto-generated.
2. Import the repository into Vercel — [`vercel.json`](vercel.json) is preconfigured. Set `VITE_API_URL` to your Render API origin so both REST and Socket.IO route correctly.
3. Run `npm run db:seed` once against the production database.

**Local production-like container stack:**
```powershell
# Stop `npm run dev` first (port 4000)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

---

## ✅ Quality & Verification

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ Pass (strict TypeScript) |
| `npm run test` | ✅ 47 / 47 passing across 9 suites |
| Line coverage | ✅ 92% |
| `npm run build` | ✅ Pass |
| `npm audit` | ✅ 0 vulnerabilities |
| Load test | ✅ 59 ms p95 with 12 concurrent workers (see `docs/PERFORMANCE.md`) |

*Measurements taken locally on the author's machine; re-run the commands above on yours to reproduce.*

---

## 🗺 Roadmap

- [x] Step 0 — Monorepo, Prisma schema, Docker Compose, CI, health check
- [x] Step 1 — Authentication, JWT refresh rotation + reuse detection, RBAC
- [x] Step 2 — Projects, tasks, drag-and-drop Kanban (fractional indexing + optimistic concurrency)
- [x] Step 3 — Real-time sync, presence, team chat
- [x] Step 4 — Comments, @mentions, notifications, file sharing
- [x] Step 5 — Analytics, indexes, caching, load testing
- [x] Step 6 — Streaming AI copilot with tool calling, summaries & workload optimization
- [x] Step 7 — Security hardening, 92% coverage, 0 audit vulnerabilities, `/metrics`
- [x] Step 8 — Docker image, Render/Vercel configs, architecture & portfolio docs
- [x] Step 9 — WhatsApp-grade chat upgrades: reactions, emoji picker, author-only edit/delete, reconnect snapshot sync

---

## 📚 Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system design, tradeoffs, scaling path, interview Q&A
- [`docs/TEAMFLOW_BLUEPRINT.md`](docs/TEAMFLOW_BLUEPRINT.md) — roadmap & portfolio strategy
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) — indexes, `EXPLAIN ANALYZE`, measured load test
- [`docs/SECURITY.md`](docs/SECURITY.md) — controls & threat model
- [`docs/AI.md`](docs/AI.md) — AI provider design, guardrails, eval harness

---

## 💼 Resume Highlights — Karne Siddhartha

- Architected a multi-workspace collaboration platform with JWT refresh-token rotation, token-family reuse detection, and 4-level workspace/project RBAC.
- Built a real-time Kanban board with fractional indexing and optimistic concurrency; server-authoritative neighbor resolution in serializable transactions enables conflict-free concurrent reordering.
- Implemented JWT-authenticated Socket.IO rooms with presence, live task propagation, @mention fan-out, and WhatsApp-grade team chat (reactions, author-only edit/delete, read receipts, reconnect snapshot reconciliation).
- Designed indexed PostgreSQL aggregations and stampede-safe caching for burndown, velocity, and workload analytics; measured 59 ms p95 under 12 concurrent workers.
- Built a streaming AI copilot over authenticated Socket.IO with a 4-tier provider strategy, live web search, PDF/document Q&A, AI image/thumbnail generation, and zero-dependency PDF/PPTX writers.
- Achieved 92% line coverage across 47 tests with 0 dependency vulnerabilities; containerized with Docker and configured CI/CD for Render + Vercel.

---

## 📄 License

MIT © 2026 **Karne Siddhartha**. See [LICENSE](LICENSE).

---

<div align="center">

**Built with care by Karne Siddhartha** · If you're a recruiter or engineer and want to discuss this project, reach out at `k.siddhartha.ai@gmail.com`.

⭐ **Star this repo** if you found it useful — it helps this project reach more people worldwide.

</div>
