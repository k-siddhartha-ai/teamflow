# 🚀 TeamFlow – AI-Powered Intelligent Project Management & Real-Time Developer Collaboration Platform

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Full Stack Developer, Creator of TeamFlow" width="160" height="160" />

  <h2>TEAMFLOW</h2>

  ### Plan Smarter. Collaborate Faster. Build Better.

  **An AI-powered project management and real-time team collaboration platform.**

  Developed by **[Karne Siddhartha](https://github.com/k-siddhartha-ai)** — AI & Machine Learning Engineer · Full-Stack Developer

  [GitHub](https://github.com/k-siddhartha-ai) ·
  [LinkedIn](https://www.linkedin.com/in/karne-siddhartha-163bb1369/) ·
  [Portfolio](https://k-siddhartha-ai.github.io/portfolio/) ·
  [Hugging Face](https://huggingface.co/Siddhartha001) ·
  [Email](mailto:karnesiddhartha04@gmail.com)

  ---

  ![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
  ![React](https://img.shields.io/badge/React-Frontend-61DAFB?style=for-the-badge&logo=react&logoColor=black)
  ![Node.js](https://img.shields.io/badge/Node.js-Backend-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
  ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
  ![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
  ![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)

  [![Tests](https://img.shields.io/badge/Tests-47%20passing-2563EB?style=for-the-badge&logo=jest&logoColor=white)](#testing--code-quality)
  [![Coverage](https://img.shields.io/badge/Coverage-92%25-0891B2?style=for-the-badge)](#testing--code-quality)
  [![Audit](https://img.shields.io/badge/npm%20audit-0%20vulnerabilities-16A34A?style=for-the-badge)](#testing--code-quality)
  [![License: MIT](https://img.shields.io/badge/License-MIT-64748B?style=for-the-badge)](LICENSE)

</div>

---

## 🌟 Overview

**TeamFlow** is an AI-powered project management and real-time developer collaboration platform built by **Karne Siddhartha** to help individuals, development teams, and organizations plan projects, manage tasks, communicate effectively, and improve productivity.

Modern engineering teams juggle disconnected tools for project tracking, chat, file sharing, analytics, and AI assistance. TeamFlow unifies all of them in one secure, real-time workspace.

From interactive drag-and-drop Kanban boards and WhatsApp-grade team chat to burndown/velocity analytics and a streaming AI copilot that generates PDFs, slide decks, images, and answers from your uploaded documents — TeamFlow covers the complete project lifecycle.

**The vision:** an intelligent collaboration workspace where project management, communication, analytics, and AI assistance work together seamlessly — with production-grade engineering behind every layer.

---

## 🎯 What Makes TeamFlow Different?

Most portfolio apps stop at CRUD. TeamFlow solves the real engineering problems that appear in collaborative products and proves each one with tests and measurements.

| Area | TeamFlow Solution | Engineering Proof |
|---|---|---|
| Project Management | Multi-workspace projects, tasks, priorities, assignees, comments, attachments | Shared Zod DTOs, Prisma transactions |
| Task Organization | Drag-and-drop Kanban with **fractional indexing** + `version` optimistic concurrency (`409` on conflict) | Single-row reorder writes; serializable neighbor resolution |
| Real-Time Collaboration | Socket.IO rooms, presence, typing indicators, read receipts, @mention fan-out | JWT-authenticated rooms, integration-tested |
| WhatsApp-Grade Chat | Author-only edit/delete (soft delete), emoji reactions + picker, file/image sharing, **`chat:sync` snapshot on reconnect** | No stale deleted messages after disconnect/reload |
| Access Management | 4-level RBAC (`OWNER > ADMIN > MEMBER > VIEWER`) enforced on REST and sockets | Auth & security test suites |
| AI Productivity | Streaming ChatGPT/Perplexity-style copilot with a **4-tier provider strategy**, tool calling, cancellation, persisted conversations | Works even with no API key; honest offline mode |
| Document Generation | Zero-dependency **PDF 1.4** and **OOXML/ZIP `.pptx` writers**, Markdown export, AI images & 16:9 thumbnails | Signed preview/download URLs |
| Knowledge Assistance | Uploaded PDF/DOC/TXT/CSV/JSON Q&A (`pdf-parse` v2) + live web search (Serper-compatible) | Document-context isolation + relevance guards |
| Analytics | Burndown, weekly velocity, status distribution, cycle time, workload | Indexed SQL aggregations + stampede-safe cache |
| Scalability & Reliability | Modular monorepo, Docker, CI, `/health`, `/metrics` | 59 ms p95 under 12 concurrent workers |

---

## ✨ Core Features

### 1. Authentication & Role-Based Access Control
- Secure registration and login with bcrypt password hashing.
- Short-lived JWT access tokens + **rotating refresh tokens in HttpOnly cookies** with token-family reuse detection and revocation.
- Four workspace roles: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` — enforced on REST routes and Socket.IO rooms.
- Zod validation on every input, consistent error envelope, request IDs.

### 2. Intelligent Project Management
- Create multiple workspaces, projects, and development tasks.
- Assign tasks, set deadlines, priorities, and statuses; track full activity history.
- Task modal with descriptions, comments, `@mentions`, and MIME-validated attachments.
- Interactive drag-and-drop Kanban board backed by fractional indexing and optimistic concurrency so concurrent edits never silently overwrite each other.

### 3. Real-Time Team Collaboration (WhatsApp-Grade)
- JWT-authenticated Socket.IO project rooms.
- Instant task create/update/delete/move propagation and online/offline presence avatars.
- Animated per-user typing indicators and ✓✓ read receipts.
- Persistent team chat with image & file sharing.
- **Emoji reactions** (`👍 ❤️ 😂 🎉` quick bar + 12-emoji picker) with reaction pills, counts, and who-reacted tooltips.
- **Emoji picker in the composer** for inserting symbols into messages.
- **Author-only Edit** (`(edited)` label) and **author-only Delete** (`🚫 This message was deleted`) — server-enforced.
- **`chat:sync` authoritative snapshot on join/reconnect** so edits, reactions, and deletions always reconcile across screens.

### 4. AI-Powered Assistant
Google Gemini, OpenAI-compatible APIs, OpenRouter, and Groq — connect any provider at runtime through the 🔑 **Settings modal** (no restart, keys never committed to Git).

- Streaming responses over authenticated Socket.IO with stop/cancel and persisted conversation history.
- **4-tier provider strategy:** configured LLM → structured knowledge + relevance-guarded Wikipedia lookup → free no-key streaming LLM → honest offline engine.
- Executable project tools: create task, rebalance workload, send summary to chat.
- Project summaries, task descriptions (exact requested line counts, unique per task, no prompt echo), planning assistance, and workload optimization.

### 5. AI Document & Content Generation
- Generate **PDF documents**, **PowerPoint presentations (.pptx)**, and **Markdown** files.
- Generate AI **images and 16:9 thumbnails** (embedded into slides when requested).
- Upload **PDF, DOC, TXT, CSV, JSON** files and ask contextual questions about their contents.
- Signed preview & download URLs for generated deliverables.

### 6. Live Web Search Integration
- **Implemented** Serper-compatible live web search (`SEARCH_API_URL` / `SEARCH_API_KEY`) configurable in the in-app Settings modal.
- Relevance-guarded retrieval so current facts, news, and prices are grounded in live results rather than hallucinated.

### 7. Analytics Dashboard
- Project progress and task status distribution.
- Burndown chart, weekly velocity, cycle-time analysis, and per-member workload.
- Indexed parallel SQL aggregations with stampede-safe caching.

### 8. Security & Reliability
- bcrypt hashing, JWT rotation, RBAC, Zod validation, rate limiting.
- Helmet secure headers, CORS/Origin allowlist, UUID + MIME-validated uploads.
- Structured Pino logging, request IDs, `/health`, `/metrics`, GitHub Actions CI.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A[React + Vite Frontend] --> B[Express REST API]
    A <--> C[Authenticated Socket.IO]
    B --> D[Auth / JWT Rotation / RBAC]
    B --> E[Projects / Tasks / Kanban / Analytics]
    B --> F[AI Copilot + Document Writers]
    C --> G[Rooms / Presence / Chat / AI Stream]
    D --> H[(PostgreSQL + Prisma)]
    E --> H
    G --> H
    F --> H
    F --> I[Gemini / OpenAI / OpenRouter / Groq]
    F --> J[Serper Web Search + Wikipedia]
```

**Architecture principles:** modular backend services, reusable React components, shared TypeScript/Zod contracts (`packages/shared`), secure auth & authorization, event-driven real-time sync, database-backed persistence, provider-independent AI routing, maintainable and testable code.

**Design decisions:** fractional indexing for O(1) board reorder writes; soft deletes + reconnect snapshots for reliable chat state; a 4-tier AI router so the product works with or without paid keys. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for full tradeoffs and interview Q&A.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 18, TypeScript (strict), Vite |
| Styling | Tailwind CSS, Lucide icons |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL 16, Prisma ORM |
| Real-Time | Socket.IO |
| Authentication | JWT (access + rotating refresh), bcrypt |
| Validation | Zod |
| AI Integration | Gemini, OpenAI-compatible APIs, OpenRouter, Groq, Wikipedia |
| Web Search | Serper-compatible API |
| Documents | `pdf-parse` v2, custom zero-dependency PDF 1.4 & OOXML/ZIP writers |
| Testing | Jest, Supertest, socket.io-client |
| DevOps | Docker, Docker Compose, GitHub Actions |
| Deployment | Vercel (web), Render (API + managed Postgres) |
| Version Control | Git, GitHub |

---

## 📂 Project Structure

```text
TeamFlow/
├── apps/
│   ├── api/                 # Express, Prisma schema & migrations, Socket.IO, AI, tests
│   │   ├── prisma/          # schema.prisma, migrations/, seed.ts
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── middleware/
│   │   │   ├── modules/     # ai, analytics, auth, chat, comments, files, notifications
│   │   │   ├── realtime/    # events.ts, socket.ts
│   │   │   ├── routes/
│   │   │   └── utils/
│   │   └── tests/           # 9 Jest/Supertest suites
│   └── web/                 # React + Vite + Tailwind
│       └── src/
│           ├── components/  # AIAssistantModal, AISettingsModal, TaskModal, ...
│           ├── context/     # AuthContext, SocketContext
│           ├── lib/
│           └── pages/       # Dashboard, Projects, Board, Analytics, Auth
├── packages/
│   └── shared/              # Shared Zod schemas & TypeScript DTOs
├── assets/
│   └── karne-siddhartha.png # Author portrait
├── docs/                    # ARCHITECTURE, SECURITY, PERFORMANCE, AI, BLUEPRINT
├── scripts/                 # load-test.mjs
├── docker-compose.yml
├── docker-compose.prod.yml
├── render.yaml
├── vercel.json
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
└── README.md
```

---

## ⚙️ Installation & Setup

**Prerequisites:** Node.js 20+, npm, Git, Docker Desktop.

### 1. Clone the Repository
```bash
git clone https://github.com/k-siddhartha-ai/teamflow.git
cd teamflow
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
```bash
cp .env.example .env          # macOS / Linux
copy .env.example .env        # Windows PowerShell
```

The local development defaults in `.env.example` are ready to run. To enable live AI answers, add your key inside the in-app 🔑 Settings modal or set `AI_API_KEY` in `.env`.

> **Security:** Never commit `.env`, `apps/api/.ai-runtime.json`, API keys, or production secrets. They are excluded by `.gitignore`.

### 4. Start PostgreSQL
```bash
docker compose up -d
```

### 5. Generate Prisma Client, Migrate & Seed
```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 6. Start the Application
```bash
npm run dev
```

Open **http://localhost:5173**. Seeded demo accounts:

| Email | Password | Role |
|---|---|---|
| `priya@teamflow.dev` | `Password123!` | OWNER |
| `sam@teamflow.dev` | `Password123!` | ADMIN |
| `alex@teamflow.dev` | `Password123!` | MEMBER |
| `jordan@teamflow.dev` | `Password123!` | VIEWER |

**Try it in two browser windows with different users:** drag a task on the Kanban board; send a message in Team Chat, react with 👍, edit/delete your own message, insert an emoji from the composer; open the AI Assistant to request a PDF, PPTX, image, or upload a document and ask about it. Everything syncs live.

---

## 📜 Commands

| Command | Description |
|---|---|
| `npm run dev` | Start API (`:4000`) + Web (`:5173`) with hot reload |
| `npm run build` | Build all workspaces |
| `npm run typecheck` | Strict TypeScript check across shared, API, web |
| `npm run test` | Run all 9 Jest + Supertest suites (47 tests) |
| `npm run test:coverage` | Tests with coverage report |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Apply/create dev migration |
| `npm run db:seed` | Idempotent demo data seed |
| `npm run db:studio` | Browse PostgreSQL visually |
| `node scripts/load-test.mjs 120 12` | Reproducible p50/p95/p99 load test |
| `npm audit` | Dependency vulnerability scan |

---

## 🔌 API & Real-Time Events

**REST (`/api/v1`):** `/auth/login`, `/auth/refresh`, `/auth/logout`, `/workspaces`, `/projects`, `/projects/:id/tasks`, `/projects/:id/messages`, `/projects/:id/analytics`, `/notifications`, `/ai/settings`, `/ai/chat`, `/ai/documents/:id`, `/ai/images/:id`

**Socket.IO (JWT-authenticated):** `project:join`, `task:created`, `task:updated`, `task:deleted`, `presence:update`, `typing:update`, `chat:message`, `chat:edit` → `chat:edited`, `chat:delete` → `chat:deleted`, `chat:react` → `chat:reaction`, `chat:sync`, `chat:read`, `ai:stream`, `ai:chunk`, `ai:done`

---

## 🧪 Testing & Code Quality

| Check | Result (measured locally) |
|---|---|
| `npm run typecheck` | ✅ Pass (strict TypeScript) |
| `npm run test` | ✅ **47 / 47** passing across **9 suites** |
| `npm run test:coverage` | ✅ **92%** line coverage |
| `npm run build` | ✅ Pass |
| `npm audit` | ✅ **0 vulnerabilities** |
| Load test (`120` reqs, `12` workers) | ✅ **59 ms p95** |

Covers authentication & token rotation, RBAC, Kanban concurrency, real-time chat (edit/delete/reactions/reconnect sync), analytics, AI provider fallback, security headers, and health checks. Re-run the commands above to reproduce every number on your machine.

---

## 🚀 Deployment

| Component | Platform | Config |
|---|---|---|
| Frontend | Vercel | `vercel.json` (`VITE_API_URL` → API origin) |
| Backend | Render | `render.yaml` (`WEB_ORIGIN` → Vercel origin) |
| Database | Managed PostgreSQL on Render | Prisma migrations + `npm run db:seed` |
| Containers | Docker / Docker Compose | `apps/api/Dockerfile`, `docker-compose.prod.yml` |

Local production-like stack:
```powershell
# Stop `npm run dev` first (port 4000)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

---

## 🗺️ Project Roadmap

- [x] Monorepo, Prisma schema, Docker Compose, CI, health check
- [x] Authentication, JWT refresh rotation + reuse detection, RBAC
- [x] Workspaces, projects, tasks, drag-and-drop Kanban (fractional indexing + optimistic concurrency)
- [x] Real-time sync, presence, team chat
- [x] Comments, @mentions, notifications, file sharing
- [x] Analytics, indexes, caching, load testing
- [x] Streaming AI copilot with tool calling, summaries & workload optimization
- [x] AI images/thumbnails, PDF & PPTX generation, document Q&A, live web search
- [x] Security hardening, 92% coverage, 0 audit vulnerabilities, `/metrics`
- [x] Docker image, Render/Vercel configs, architecture & portfolio docs
- [x] WhatsApp-grade chat: reactions, emoji picker, author-only edit/delete, reconnect snapshot sync

---

## 📸 Application Screenshots

Capture and add screenshots from your running app to make the project instantly tangible for recruiters:

```text
assets/dashboard.png      → Dashboard & projects
assets/kanban.png         → Drag-and-drop Kanban board
assets/chat.png           → WhatsApp-style chat with reactions
assets/analytics.png      → Burndown, velocity & workload
assets/ai-assistant.png   → Streaming copilot, PDF/PPTX/image generation
```

---

## 💼 Engineering Highlights & Resume Bullets

- Architected a multi-workspace collaboration platform with JWT refresh-token rotation, token-family reuse detection, and 4-level workspace/project RBAC.
- Built a real-time Kanban board with fractional indexing and optimistic concurrency; server-authoritative neighbor resolution enables conflict-free concurrent reordering.
- Implemented JWT-authenticated Socket.IO rooms with presence, live task propagation, @mention fan-out, and WhatsApp-grade team chat (reactions, emoji picker, author-only edit/delete, read receipts, reconnect snapshot reconciliation).
- Designed indexed PostgreSQL aggregations and stampede-safe caching for burndown, velocity, and workload analytics; measured 59 ms p95 under 12 concurrent workers.
- Built a streaming AI copilot over authenticated Socket.IO with a 4-tier provider strategy, live web search, uploaded document Q&A, AI image/thumbnail generation, and zero-dependency PDF/PPTX writers.
- Achieved 92% line coverage across 47 tests with 0 dependency vulnerabilities; containerized with Docker and configured CI/CD for Render + Vercel.

---

## 📚 Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system design, tradeoffs, scaling path, interview Q&A
- [`docs/TEAMFLOW_BLUEPRINT.md`](docs/TEAMFLOW_BLUEPRINT.md) — roadmap & portfolio strategy
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) — indexes, `EXPLAIN ANALYZE`, measured load test
- [`docs/SECURITY.md`](docs/SECURITY.md) — controls & threat model
- [`docs/AI.md`](docs/AI.md) — AI provider design, guardrails, eval harness

---

## 👨‍💻 About the Developer

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - Software Developer and TeamFlow Creator" width="150" />

  ### Karne Siddhartha

  **AI & Machine Learning Engineer | Full-Stack Developer**

  B.Tech Student · AIML

  Passionate about Artificial Intelligence, Machine Learning, Full-Stack Development, Software Engineering, and building practical technology solutions used by real teams. Open to internships, full-time roles, and collaborative projects.

  [![GitHub](https://img.shields.io/badge/GitHub-k--siddhartha--ai-181717?style=for-the-badge&logo=github)](https://github.com/k-siddhartha-ai)

  [![LinkedIn](https://img.shields.io/badge/LinkedIn-Karne%20Siddhartha-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/karne-siddhartha-163bb1369/)

  [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white)](https://k-siddhartha-ai.github.io/portfolio/)

  [![Hugging Face](https://img.shields.io/badge/Hugging%20Face-Projects-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)](https://huggingface.co/Siddhartha001)

  [![Email](https://img.shields.io/badge/Email-Contact-EA4335?style=for-the-badge&logo=gmail&logoColor=white)](mailto:karnesiddhartha04@gmail.com)

</div>

---

## 📄 License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE) for details.

---

<div align="center">

  ### Building Technology That Makes Teams More Productive.

  **Designed and developed by Karne Siddhartha.**

  If you are a developer, recruiter, engineering professional, or technology enthusiast, explore TeamFlow and connect with me.

  ⭐ If you find this project interesting, consider starring the repository.

  **Let's connect, collaborate and build something meaningful!**

</div>
