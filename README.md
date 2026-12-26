# TeamFlow

**AI-Powered Intelligent Project Management and Developer Collaboration Platform**

TypeScript · React · Tailwind CSS · Node.js · Express · PostgreSQL · Prisma · Socket.IO · JWT · Zod · Jest/Supertest · Docker · Vercel · Render

A full-stack platform where software teams manage projects, drag tasks on a live Kanban board, chat in real time, receive @mention notifications, share files, track velocity/burndown/workload, and use an AI assistant for summaries, task breakdowns, and workload optimization.

## Features

- **Auth & RBAC** — bcrypt passwords, JWT access tokens + rotating refresh tokens with token-family reuse detection, 4 workspace roles (`OWNER > ADMIN > MEMBER > VIEWER`)
- **Projects & Kanban** — drag-and-drop board with fractional indexing, server-authoritative neighbor positions, optimistic concurrency (`version` + `409`), task modal with comments, @mentions and attachments
- **Real-time collaboration** — JWT-authenticated Socket.IO rooms, live board sync, online presence avatars, animated per-user typing indicators, WhatsApp-style message bubbles & read receipts (✓✓), persisted team chat, notification fan-out
- **Analytics** — burndown, weekly velocity, status distribution, cycle time, and workload charts from parallel SQL aggregations with stampede-safe caching
- **Real-time AI copilot with live API connection** — in-app key icon to connect Gemini/OpenAI/OpenRouter/Groq + Serper live web search at runtime (no restart); ChatGPT/Gemini/Perplexity-style streaming over Socket.IO with a **4-tier provider strategy** (your `AI_API_KEY`, structured/Wikipedia-grounded factual lookup with relevance guards, free no-key streaming LLM, offline engine) plus optional **live web search** (`SEARCH_API_URL`/`SEARCH_API_KEY`); beginner-friendly structured answers (definition, applications, advantages, disadvantages, uses, past/present/future), exact line-count adherence, **AI images & 16:9 thumbnails**, **prompt-to-PDF/Markdown and multi-slide PPTX generation with embedded images** (zero-dependency PDF & OOXML/ZIP writers), **uploaded PDF/document Q&A** (`pdf-parse` v2), document-context isolation, persisted conversations, cancellation, and project tools
- **Security & observability** — Helmet headers, CORS/Origin allowlist, Zod validation, MIME-validated UUID uploads, `/health`, `/metrics`, structured logs, 92% test coverage, 0 audit vulnerabilities

## Quick start (local development)

```powershell
# 1. Install dependencies
npm install

# 2. Start PostgreSQL (requires Docker Desktop running)
docker compose up -d

# 3. Environment (local dev defaults already provided)
copy .env.example .env

# 4. Generate Prisma client, apply migrations, seed demo data
npm run db:generate
npm run db:migrate
npm run db:seed

# 5. Start API (:4000) + Web (:5173) with hot reload
npm run dev
```

Open **http://localhost:5173** and sign in with the seeded demo account:

| Email | Password | Role |
|---|---|---|
| `priya@teamflow.dev` | `Password123!` | OWNER |
| `sam@teamflow.dev` | `Password123!` | ADMIN |
| `alex@teamflow.dev` | `Password123!` | MEMBER |
| `jordan@teamflow.dev` | `Password123!` | VIEWER |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start API + web together |
| `npm run build` | Type-check & build all workspaces |
| `npm run typecheck` | TypeScript check across shared, API, web |
| `npm run test` | Run all Jest + Supertest suites |
| `npm run test:coverage` | Tests + coverage report |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Apply/create dev migration |
| `npm run db:seed` | Idempotent demo data seed |
| `npm run db:studio` | Browse Postgres visually |
| `node scripts/load-test.mjs 120 12` | Reproducible p50/p95/p99 load test |
| `npm audit` | Dependency vulnerability check |

## Deployment

**API + Postgres on Render, Web on Vercel:**
1. Deploy API + managed Postgres with `render.yaml` (Render Blueprint). Set `WEB_ORIGIN` to your Vercel URL; JWT secrets are auto-generated.
2. Import the repo in Vercel (`vercel.json` is preconfigured). Set `VITE_API_URL` to your Render API origin (e.g. `https://teamflow-api.onrender.com`) so REST and Socket.IO point to the API.
3. Run `npm run db:seed` against the production database once to populate the demo workspace.

**Local production-like container stack:**
```powershell
# Stop `npm run dev` first (port 4000)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

## Project structure

```
apps/
  api/          Express, Prisma schema/migrations, Socket.IO, modules, routes, tests
  web/          React + Vite + Tailwind pages, contexts, components
packages/
  shared/       Zod schemas and TypeScript DTOs shared by API & web
docs/           Blueprint, architecture, performance, security, AI notes
scripts/        Load test harness
```

## Build progress

- [x] Step 0 — Monorepo, Prisma schema, Docker Compose, CI, health check
- [x] Step 1 — Authentication, JWT refresh rotation, RBAC
- [x] Step 2 — Projects, tasks, drag-and-drop Kanban (fractional indexing + optimistic concurrency)
- [x] Step 3 — Real-time sync, presence, team chat
- [x] Step 4 — Comments, @mentions, notifications, file sharing
- [x] Step 5 — Analytics, indexes, caching, load testing
- [x] Step 6 — Streaming AI copilot with tool calling, summaries & workload optimization (39 tests; see `docs/AI.md`)
- [x] Step 7 — Security hardening, 0 audit vulnerabilities, 92% coverage, `/metrics`
- [x] Step 8 — Docker image, Render/Vercel configs, architecture & portfolio docs

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system design, tradeoffs, scaling path, interview Q&A
- [`docs/TEAMFLOW_BLUEPRINT.md`](docs/TEAMFLOW_BLUEPRINT.md) — original roadmap & resume strategy
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) — indexes, `EXPLAIN ANALYZE`, measured load test
- [`docs/SECURITY.md`](docs/SECURITY.md) — controls & threat model
- [`docs/AI.md`](docs/AI.md) — AI provider design, guardrails, eval harness

## Resume highlights (use only numbers you measured locally)

- Architected a multi-workspace collaboration platform with JWT refresh-token rotation, reuse detection, and workspace/project RBAC across 4 permission levels.
- Built a real-time Kanban board with fractional indexing and optimistic concurrency; server-authoritative neighbor resolution in serializable transactions enables conflict-free concurrent reordering.
- Implemented JWT-authenticated Socket.IO rooms with presence, live task propagation, @mention notification fan-out, and persisted team chat.
- Designed indexed PostgreSQL aggregations and stampede-safe caching for burndown, velocity, and workload analytics; measured 59 ms p95 under 12 concurrent workers.
- Built a Perplexity/ChatGPT-style streaming AI copilot over authenticated Socket.IO with a 4-tier provider strategy (configured LLM, Wikipedia-grounded factual retrieval, free no-key LLM, offline engine), PDF/document Q&A, AI image & thumbnail generation, prompt-to-PDF document generation (zero-dependency PDF writer), persisted conversations, cancellation, and executable project tools.
- Achieved 92% line coverage across 34 tests with 0 dependency vulnerabilities; containerized with Docker and configured CI/CD for Render + Vercel.
