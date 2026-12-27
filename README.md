# 🚀 TeamFlow – AI-Powered Intelligent Project Management & Real-Time Developer Collaboration Platform

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Full Stack Developer, Creator of TeamFlow" width="180" height="180" />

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

</div>

---

> 🌐 **Live Demo:** [**https://teamflow-sepia.vercel.app**](https://teamflow-sepia.vercel.app) — sign in with `priya@teamflow.dev` / `Password123!` (or click a one-click demo role).
>
> ⚠️ **Demo availability (please read):** This is a **100% free deployment** — the React frontend is hosted on Vercel, and the Express + Socket.IO API is exposed through a **free Cloudflare Tunnel to the developer's local machine** (`localhost:4000`) backed by Docker PostgreSQL. **Sign-in works only while the local API, Docker database, and tunnel are running** (kept online during interviews and scheduled demos). If sign-in fails because the demo is offline, clone the repo and follow [Installation & Setup](#️-installation--setup) to run the full app locally in a few minutes — or [contact me](mailto:karnesiddhartha04@gmail.com) for a live walkthrough.

---

## 🌟 Overview

**TeamFlow**, developed by **Karne Siddhartha**, is an AI-powered project management and real-time developer collaboration platform built to help individuals, development teams, and organizations plan projects, manage tasks, communicate effectively, and improve productivity.

Modern engineering teams juggle disconnected tools for project tracking, chat, file sharing, analytics, and AI assistance. TeamFlow unifies these capabilities in one secure, real-time workspace.

From interactive drag-and-drop Kanban boards and WhatsApp-grade team chat to project analytics and an AI copilot that generates documents, presentations, images, and answers questions about uploaded documents, TeamFlow covers the complete project lifecycle.

**The vision:** An intelligent collaboration workspace where project management, communication, analytics, and AI assistance work together seamlessly — backed by production-grade engineering practices.

---

## 📸 Live Proof — Real Application Screenshots

> Captured directly from the running TeamFlow application — **no mockups, no designs, real working software**.

### Full workspace: Kanban board + WhatsApp-style team chat

![TeamFlow live Kanban board and real-time chat with reactions, edited and deleted messages](assets/board-and-chat.png)

---

## 🎯 What Makes TeamFlow Different?

| Area | TeamFlow Solution | Engineering Focus |
|---|---|---|
| Project Management | Multi-workspace projects, tasks, priorities, assignees and comments | Modular architecture and database transactions |
| Task Organization | Drag-and-drop Kanban with **fractional indexing** and `version` optimistic concurrency (`409` on conflict) | Conflict-free concurrent updates |
| Real-Time Collaboration | Socket.IO rooms, presence, typing indicators and read receipts | Event-driven communication |
| Team Chat | Author-only message editing and soft deletion, emoji reactions + picker, file sharing, **`chat:sync` on reconnect** | Reliable cross-client synchronization |
| Access Management | Four-level RBAC: OWNER, ADMIN, MEMBER, VIEWER | Secure authorization on REST + sockets |
| AI Productivity | Streaming AI copilot, tool calling, 4-tier provider strategy, project assistance | Provider-independent integration |
| Document Generation | Zero-dependency PDF 1.4, PPTX (OOXML/ZIP) and Markdown generation; AI images & thumbnails | File processing and generation |
| Knowledge Assistance | Uploaded PDF/DOC/TXT/CSV/JSON Q&A + Serper-compatible live web search | Contextual information retrieval |
| Analytics | Burndown, velocity, cycle time and workload | Indexed PostgreSQL queries + stampede-safe cache |
| Reliability | Docker, 47 automated tests, 92% coverage, `/health` and `/metrics` | Maintainability and deployment readiness |

---

## ✨ Core Features

### 1. Authentication & Role-Based Access Control

- Secure registration and login with bcrypt password hashing.
- Short-lived JWT access tokens + **rotating refresh tokens in HttpOnly cookies** with token-family reuse detection.
- Four workspace roles: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` — enforced on both REST endpoints and Socket.IO rooms.
- Zod request validation and one-click role demo sign-in.

### 2. Intelligent Project Management
- Multiple workspaces, projects, and development tasks.
- Task assignments, priorities, deadlines, statuses, story points, activity history.
- Task descriptions, comments, `@mentions`, and MIME-validated attachments.
- Interactive drag-and-drop Kanban board with fractional indexing and optimistic concurrency control.

### 3. Real-Time Team Collaboration (WhatsApp-Grade)
- JWT-authenticated Socket.IO project rooms.
- Instant task updates, online/offline presence avatars, live typing indicators, ✓✓ read receipts.
- Persistent team messaging with image & file sharing.
- **Emoji reactions** (`👍 ❤️ 😂 🎉` quick bar + 12-emoji picker) with reaction chips, counts, and who-reacted tooltips.
- **Emoji picker in the composer** for inserting symbols into messages.
- **Author-only Edit** (`edited` label) and **author-only Delete** (`🚫 This message was deleted`) — enforced server-side.
- **`chat:sync` authoritative snapshot on join/reconnect** so no client keeps stale state after disconnects or hot reloads.

### 4. AI-Powered Assistant
Connect Google Gemini, OpenAI-compatible APIs, OpenRouter, or Groq at runtime via the 🔑 **Settings modal** — no restart required, keys never committed to Git.

- Streaming ChatGPT/Perplexity-style responses over authenticated Socket.IO with stop/cancel and persisted conversation history.
- **4-tier provider strategy:** configured LLM → structured knowledge + relevance-guarded Wikipedia lookup → free no-key streaming LLM → honest offline engine.
- Executable project tools: create task, rebalance workload, send summary to team chat.
- Project summaries, unique per-task descriptions with exact line counts (no prompt echo), planning assistance, and workload optimization.

### 5. AI Document & Content Generation
- Generate **PDF documents**, **PowerPoint presentations (.pptx)**, and **Markdown** files.
- Generate AI **images and 16:9 thumbnails** (embeddable into slides).
- Upload **PDF, DOC, TXT, CSV, JSON** files and ask contextual questions about their contents.
- Signed preview & download URLs for generated deliverables.

### 6. Live Web Search Integration
- **Implemented** Serper-compatible live web search (`SEARCH_API_URL` / `SEARCH_API_KEY`) configurable in the in-app Settings modal.
- Relevance-guarded retrieval so current facts and news are grounded in live results rather than hallucinated.

### 7. Analytics Dashboard
- Completion rate, story points done, avg cycle time, team workload.
- Burndown chart, weekly velocity, status distribution, workload by assignee.
- Indexed parallel SQL aggregations with a 15s stampede-safe cache (`CACHE HIT` badge visible in UI).

### 8. Security & Reliability
- bcrypt hashing, JWT rotation + reuse detection, 4-level RBAC, Zod validation, rate limiting.
- Helmet secure headers, CORS/Origin allowlist, UUID + MIME-validated uploads.
- Structured Pino logging, request IDs, `/health`, `/metrics`, GitHub Actions CI.

---

## 🏗️ System Architecture

TeamFlow follows a modular full-stack architecture.

```mermaid
flowchart TD
    A[React + Vite Frontend] --> B[Express REST API]
    A <--> C[Authenticated Socket.IO]

    B --> D[Authentication and RBAC]
    B --> E[Project Management]
    B --> F[AI Integration]

    C --> G[Real-Time Collaboration]

    D --> H[(PostgreSQL + Prisma)]
    E --> H
    G --> H
    F --> H

    F --> I[External AI Providers]
    F --> J[Web Search API]
```

### Architecture Principles
- Modular backend architecture with shared TypeScript/Zod contracts (`packages/shared`).
- Reusable frontend components and a single shared authenticated socket across board, chat, notifications, and AI.
- Fractional indexing for O(1) board reorder writes; soft deletes + reconnect snapshots for reliable chat.
- Provider-independent AI routing so the product works with or without paid keys.
- Maintainable, testable, containerized code.

For full tradeoffs and interview Q&A, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| Programming Languages | TypeScript, JavaScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Real-Time Communication | Socket.IO |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| AI Integration | Gemini, OpenAI-compatible APIs, OpenRouter, Groq |
| Web Search | Serper-compatible API |
| Documents | `pdf-parse` v2, zero-dependency PDF 1.4 & OOXML/ZIP writers |
| Testing | Jest, Supertest, socket.io-client |
| DevOps | Docker, Docker Compose, GitHub Actions |
| Deployment | Vercel, Render |
| Version Control | Git, GitHub |

---

## 📂 Project Structure

```text
TeamFlow/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── config/      # env, logger
│   │   │   ├── middleware/  # auth, rbac, security, rate limiting, metrics
│   │   │   ├── modules/     # ai, analytics, auth, chat, comments, files, notifications
│   │   │   ├── realtime/    # events.ts, socket.ts
│   │   │   ├── routes/      # auth, projects, workspaces, collaboration, ai, aiSettings
│   │   │   └── utils/
│   │   └── tests/           # 9 Jest/Supertest suites (47 tests)
│   └── web/                 # React + Vite + Tailwind
│       └── src/
│           ├── components/  # AIAssistantModal, AISettingsModal, TaskModal, ...
│           ├── context/     # AuthContext, SocketContext
│           ├── lib/
│           └── pages/       # Dashboard, Projects, Board, Analytics, Auth
├── packages/
│   └── shared/              # Shared Zod schemas & TypeScript DTOs
├── assets/                  # Author portrait + real application screenshots
├── docs/                    # ARCHITECTURE, SECURITY, PERFORMANCE, AI, BLUEPRINT
├── scripts/                 # load-test.mjs
├── docker-compose.yml
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites
- Node.js 20+
- npm
- Git
- Docker Desktop (for PostgreSQL)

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
cp .env.example .env
```

Local development defaults in `.env.example` are ready to use. To enable live AI responses, add your key in the in-app 🔑 Settings modal or set `AI_API_KEY` in `.env`.

> **Security:** Never commit `.env`, `apps/api/.ai-runtime.json`, API keys, passwords, or production secrets. They are excluded by `.gitignore`.

### 4. Start PostgreSQL

```bash
docker compose up -d
```

### 5. Generate Prisma Client

```bash
npm run db:generate
```

### 6. Apply Database Migrations

```bash
npm run db:migrate
```

### 7. Seed Demo Data

```bash
npm run db:seed
```

### 8. Start the Application

```bash
npm run dev
```

Open **http://localhost:5173** and sign in with a seeded demo account (or click a one-click role button on the sign-in screen):

| Email | Password | Role |
|---|---|---|
| `priya@teamflow.dev` | `Password123!` | OWNER |
| `sam@teamflow.dev` | `Password123!` | ADMIN |
| `alex@teamflow.dev` | `Password123!` | MEMBER |
| `jordan@teamflow.dev` | `Password123!` | VIEWER |

> 💡 **Note:** `npm run test` is **optional** (automated verification only) — you do **not** need to run tests to sign in. Sign-in requires only Docker PostgreSQL running, migrations + seed applied once, and `npm run dev`.

---

## 🔌 API & Real-Time Events

| Module | Responsibilities |
|---|---|
| Authentication | Registration, login, refresh rotation, logout |
| Workspaces | Workspace creation, members and role management |
| Projects | Project creation, search and filtering |
| Tasks | Task creation, assignment, drag-and-drop updates |
| Messages | Team chat, reactions, edit, delete, attachments |
| Notifications | @mentions, assignments, read state |
| Analytics | Project and team insights |
| AI Assistant | Streaming copilot, settings, generated documents & images |

**REST base:** `/api/v1` · **Socket.IO (JWT-authenticated):** `project:join`, `task:created`, `task:updated`, `task:deleted`, `presence:update`, `typing:update`, `chat:message`, `chat:edit` → `chat:edited`, `chat:delete` → `chat:deleted`, `chat:react` → `chat:reaction`, `chat:sync`, `chat:read`, `ai:stream`, `ai:chunk`, `ai:done`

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

Covers authentication & token rotation, RBAC, Kanban concurrency, real-time chat (edit/delete/reactions/reconnect sync), analytics, AI provider fallback, security headers, and health checks. Reproduce with:

```bash
npm run typecheck
npm run test
npm run test:coverage
npm run build
npm audit
```

---

## 🚀 Deployment

**🌐 Live Demo:** [**https://teamflow-sepia.vercel.app**](https://teamflow-sepia.vercel.app) — Vercel frontend (`VITE_API_URL`) → free Cloudflare Tunnel → local API (`localhost:4000`) → Docker PostgreSQL. ⚠️ Requires the author's local Docker + `npm run dev` + tunnel to be running for sign-in; otherwise run locally using [Installation & Setup](#️-installation--setup). Demo credentials are listed there too.

**Cloud Blueprint option (24/7):** `render.yaml` defines `teamflow-api` (Docker) + `teamflow-db` (managed PostgreSQL) for Render; set `VITE_API_URL` on Vercel and `WEB_ORIGIN` on Render.

| Component | Platform | Config |
|---|---|---|
| Frontend | Vercel | `vercel.json` (`VITE_API_URL` → API origin) |
| Backend | Cloudflare Tunnel → local API (live demo) / Render (`render.yaml`) | JWT auth, Socket.IO rooms |
| Database | Docker PostgreSQL (live demo) / Managed PostgreSQL on Render | Prisma migrations + `npm run db:seed` |
| Containers | Docker / Docker Compose | `apps/api/Dockerfile`, `docker-compose.prod.yml` |

Local production-like stack:
```powershell
# Stop `npm run dev` first (port 4000)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

---

## 🗺️ Project Roadmap

- [x] Project architecture and planning
- [x] Core authentication and authorization (JWT rotation, reuse detection, RBAC)
- [x] Workspace and project management
- [x] Task management and interactive drag-and-drop Kanban
- [x] Real-time communication (presence, typing, read receipts)
- [x] WhatsApp-grade chat (edit, delete, emoji reactions, emoji picker, reconnect sync)
- [x] Comments, @mentions and notifications
- [x] AI assistant integration (streaming, 4-tier provider strategy, tool calling)
- [x] AI document, presentation, image generation and uploaded document Q&A
- [x] Serper-compatible live web search
- [x] Analytics dashboard (burndown, velocity, cycle time, workload)
- [x] Comprehensive automated testing (47 tests, 92% coverage, 0 vulnerabilities)
- [x] Docker, CI/CD and Render + Vercel deployment configs

---

## 📸 Complete Screenshot Gallery (Proof of Work)

### Authentication & Workspace

| Sign in with one-click demo roles | Workspace command center & RBAC roles |
|---|---|
| ![TeamFlow sign in](assets/auth.png) | ![TeamFlow dashboard](assets/dashboard.png) |

### Projects & Kanban Board

| Projects overview | Live drag-and-drop Kanban board |
|---|---|
| ![TeamFlow projects](assets/projects.png) | ![TeamFlow Kanban board](assets/kanban.png) |

### WhatsApp-Grade Real-Time Team Chat

![TeamFlow real-time chat with emoji reactions, edited label, deleted-message state, attachments and emoji composer](assets/chat.png)

### AI Copilot, Generated PDF & Live Provider Settings

| Streaming AI copilot with grounded knowledge | AI-generated 2-page PDF document card | Runtime Gemini + Serper connection status |
|---|---|---|
| ![TeamFlow AI copilot](assets/ai-assistant.png) | ![TeamFlow generated PDF](assets/ai-document.png) | ![TeamFlow live AI settings](assets/ai-settings.png) |

### Notifications & Analytics

| @mentions and task notifications | Project analytics with cache hit, burndown, velocity, status and workload |
|---|---|
| ![TeamFlow notifications](assets/notifications.png) | ![TeamFlow analytics](assets/analytics.png) |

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

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Machine Learning Engineer and Full-Stack Developer" width="180" height="180" />

  ### Karne Siddhartha

  **AI & Machine Learning Engineer | Full-Stack Developer**

  B.Tech Student · Artificial Intelligence and Machine Learning

  Interested in Artificial Intelligence, Machine Learning, Full-Stack Development, Software Engineering and building practical technology solutions used by real teams. Open to internships, full-time engineering roles, and collaborative projects.

  **Creator and Developer of TeamFlow**

  [![GitHub](https://img.shields.io/badge/GitHub-k--siddhartha--ai-181717?style=for-the-badge&logo=github)](https://github.com/k-siddhartha-ai)

  [![LinkedIn](https://img.shields.io/badge/LinkedIn-Karne%20Siddhartha-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/karne-siddhartha-163bb1369/)

  [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white)](https://k-siddhartha-ai.github.io/portfolio/)

  [![Hugging Face](https://img.shields.io/badge/Hugging%20Face-Projects-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)](https://huggingface.co/Siddhartha001)

  [![Email](https://img.shields.io/badge/Email-Contact-EA4335?style=for-the-badge&logo=gmail&logoColor=white)](mailto:karnesiddhartha04@gmail.com)

</div>

---

## 📄 License

This project is licensed under the **MIT License**.

See [LICENSE](LICENSE) for details.

---

<div align="center">

  ### Building Technology That Makes Teams More Productive.

  **Designed and developed by Karne Siddhartha.**

  If you are a developer, recruiter, engineering professional or technology enthusiast, explore TeamFlow and connect with me.

  ⭐ If you find this project interesting, consider starring the repository.

  **Let's connect, collaborate and build something meaningful!**

</div>
