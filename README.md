# 🚀 TeamFlow – AI-Powered Intelligent Project Management & Real-Time Developer Collaboration Platform

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Machine Learning Engineer, Full-Stack Developer and Creator of TeamFlow" width="180" height="180" />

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

## 🌟 Overview

**TeamFlow**, developed by **Karne Siddhartha**, is an AI-powered project management and real-time developer collaboration platform built to help individuals, development teams, and organizations plan projects, manage tasks, communicate effectively, and improve productivity.

Modern engineering teams juggle disconnected tools for project tracking, chat, file sharing, analytics, and AI assistance. TeamFlow unifies these capabilities in one secure, real-time workspace.

From interactive drag-and-drop Kanban boards and real-time team chat to project analytics and an AI copilot that generates documents, presentations, images, and answers questions about uploaded documents, TeamFlow aims to cover the complete project lifecycle.

**The vision:** An intelligent collaboration workspace where project management, communication, analytics, and AI assistance work together seamlessly.

---

## 🎯 What Makes TeamFlow Different?

| Area | TeamFlow Solution | Engineering Focus |
|---|---|---|
| Project Management | Multi-workspace projects, tasks, priorities, assignees and comments | Modular architecture and database transactions |
| Task Organization | Drag-and-drop Kanban with fractional indexing and optimistic concurrency | Concurrent update handling |
| Real-Time Collaboration | Socket.IO rooms, presence, typing indicators and read receipts | Event-driven communication |
| Team Chat | Message editing, deletion, emoji reactions and file sharing | Reliable synchronization |
| Access Management | Four-level RBAC: OWNER, ADMIN, MEMBER, VIEWER | Secure authorization |
| AI Productivity | Streaming AI copilot, tool calling and project assistance | Provider-independent integration |
| Document Generation | PDF, PPTX and Markdown generation | File processing |
| Knowledge Assistance | Uploaded document Q&A and web search | Contextual information retrieval |
| Analytics | Burndown, velocity, cycle time and workload | Indexed database queries |
| Reliability | Docker, automated testing and monitoring | Maintainability and deployment readiness |

---

## ✨ Core Features

### 1. Authentication & Role-Based Access Control

- Secure registration and login with bcrypt password hashing.
- JWT-based authentication.
- Refresh-token management.
- Four workspace roles: OWNER, ADMIN, MEMBER and VIEWER.
- Protected REST API endpoints.
- Role-based access enforcement.

### 2. Intelligent Project Management

- Multiple workspaces and projects.
- Development task creation and management.
- Task assignments, priorities, deadlines and statuses.
- Project activity tracking.
- Task descriptions, comments and attachments.
- Interactive drag-and-drop Kanban board.
- Optimistic concurrency control.

### 3. Real-Time Team Collaboration

- Real-time communication using Socket.IO.
- Project-specific communication rooms.
- Instant task updates.
- Online/offline presence.
- Live typing indicators.
- Persistent team messaging.
- Message editing and deletion.
- Emoji reactions.
- Read receipts.
- File and image sharing.
- @Mentions and notifications.
- Reconnection synchronization.

### 4. AI-Powered Assistant

Supported AI provider integrations:

- Google Gemini.
- OpenAI-compatible APIs.
- OpenRouter.
- Groq.

Capabilities:

- Generate project summaries.
- Create task descriptions.
- Assist with project planning.
- Answer project-related questions.
- Generate documents and presentations.
- Analyze uploaded documents.
- Assist with workload optimization.
- Stream AI responses in real time.

### 5. AI Document & Content Generation

- Generate PDF documents.
- Generate PowerPoint presentations.
- Create Markdown documents.
- Generate AI images and thumbnails when supported by the configured provider.
- Upload PDF, DOC, TXT, CSV and JSON files.
- Ask contextual questions about uploaded documents.
- Generate downloadable deliverables.

### 6. Live Web Search Integration

- Serper-compatible search API integration.
- Configurable search API credentials.
- Search-assisted AI responses.
- Contextual information retrieval.
- Live information retrieval when the search provider is configured.

### 7. Analytics Dashboard

- Project progress tracking.
- Task status distribution.
- Team workload analytics.
- Weekly productivity insights.
- Project velocity.
- Burndown charts.
- Cycle-time analysis.

### 8. Security & Reliability

- Password hashing.
- Authentication middleware.
- Role-based authorization.
- Request validation.
- Rate limiting.
- Secure HTTP headers.
- CORS configuration.
- File upload validation.
- Structured application logging.
- Health monitoring.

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

    D --> H[(PostgreSQL)]
    E --> H
    G --> H
    F --> H

    F --> I[External AI Providers]
    F --> J[Web Search API]
```

### Architecture Principles

- Modular backend architecture.
- Reusable frontend components.
- Shared TypeScript contracts.
- Secure authentication and authorization.
- Real-time event-driven communication.
- Database-backed persistence.
- Provider-independent AI integration.
- Maintainable and testable code.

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
| Testing | Jest, Supertest |
| DevOps | Docker, Docker Compose |
| Deployment | Vercel, Render |
| Version Control | Git, GitHub |

---

## 📂 Project Structure

```text
TeamFlow/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── controllers/
│   │   │   ├── middleware/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   ├── sockets/
│   │   │   └── server.ts
│   │   └── package.json
│   │
│   └── web/
│       ├── src/
│       │   ├── components/
│       │   ├── pages/
│       │   ├── hooks/
│       │   ├── services/
│       │   └── App.tsx
│       └── package.json
│
├── packages/
│   └── shared/
│
├── prisma/
│   ├── schema.prisma
│   └── migrations/
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SECURITY.md
│   ├── PERFORMANCE.md
│   └── AI.md
│
├── assets/
│   ├── karne-siddhartha.png
│   ├── dashboard.png
│   ├── kanban.png
│   ├── chat.png
│   └── ai-assistant.png
│
├── scripts/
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
- Docker Desktop
- PostgreSQL or Docker Compose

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

For Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Example configuration:

```env
NODE_ENV=development
PORT=4000

DATABASE_URL=postgresql://postgres:password@localhost:5432/teamflow

JWT_SECRET=your_secure_random_secret
JWT_REFRESH_SECRET=your_secure_refresh_secret

CLIENT_URL=http://localhost:5173

AI_PROVIDER=gemini
AI_API_KEY=your_ai_api_key
AI_BASE_URL=your_ai_api_base_url
AI_MODEL=your_ai_model

SEARCH_API_KEY=your_serper_api_key
SEARCH_API_URL=https://google.serper.dev/search
```

**Security:** Never commit `.env` files, API keys, passwords or production secrets to GitHub.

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

Open:

```text
http://localhost:5173
```

*Ensure all commands and environment variables match the actual repository configuration.*

---

## 🔌 API Overview

| Module | Responsibilities |
|---|---|
| Authentication | Registration, login, refresh and logout |
| Workspaces | Workspace creation and management |
| Projects | Project management |
| Tasks | Task creation, assignment and updates |
| Messages | Team communication |
| Notifications | User notifications |
| Analytics | Project and team insights |
| AI Assistant | AI-powered assistance |
| Documents | Document generation and management |

Real-time communication is handled through authenticated Socket.IO connections.

---

## 🧪 Testing & Code Quality

TeamFlow emphasizes maintainable and reliable software engineering.

Quality checks include:

- Unit testing.
- Integration testing.
- API testing.
- Real-time communication testing.
- TypeScript type checking.
- Production build verification.
- Dependency security auditing.

Run the available checks:

```bash
npm run typecheck
npm run test
npm run test:coverage
npm run build
npm audit
```

Publish actual test counts, coverage percentages and performance measurements only after verifying them against the current codebase.

---

## 🚀 Deployment

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Managed PostgreSQL |
| Source Code | GitHub |
| Containerization | Docker |

Deployment documentation covers environment configuration, database migrations, production builds, CORS, API deployment and WebSocket configuration.

**Live Demo:** Add your deployed TeamFlow URL here.

---

## 🗺️ Project Roadmap

- [x] Project architecture and planning
- [x] Core authentication and authorization
- [x] Workspace and project management
- [x] Task management
- [x] Kanban board
- [x] Real-time communication
- [x] AI assistant integration
- [x] Analytics dashboard
- [ ] Advanced AI productivity features
- [ ] Performance optimization
- [ ] Comprehensive automated testing
- [ ] Production deployment
- [ ] Further scalability improvements

*Update the checkboxes to reflect the actual implementation status.*

---

## 📸 Application Screenshots

Add screenshots from the actual running application.

| Feature | Screenshot |
|---|---|
| Dashboard | `assets/dashboard.png` |
| Kanban Board | `assets/kanban.png` |
| Team Chat | `assets/chat.png` |
| AI Assistant | `assets/ai-assistant.png` |

Example:

```markdown
![TeamFlow Dashboard](assets/dashboard.png)

![TeamFlow Kanban Board](assets/kanban.png)

![TeamFlow AI Assistant](assets/ai-assistant.png)
```

---

## 💼 Engineering Highlights

TeamFlow demonstrates practical full-stack engineering concepts:

- Designing and implementing RESTful APIs.
- Building modular applications using React and Node.js.
- Managing relational data using PostgreSQL and Prisma.
- Implementing authentication and role-based authorization.
- Building real-time systems using Socket.IO.
- Integrating external AI providers.
- Working with asynchronous operations and event-driven communication.
- Designing interactive analytics dashboards.
- Implementing automated testing.
- Containerizing applications using Docker.
- Preparing applications for cloud deployment.

---

## 👨‍💻 About the Developer

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Machine Learning Engineer and Full-Stack Developer" width="180" height="180" />

  ### Karne Siddhartha

  **AI & Machine Learning Engineer | Full-Stack Developer**

  B.Tech Student · Artificial Intelligence and Machine Learning

  Interested in Artificial Intelligence, Machine Learning, Full-Stack Development, Software Engineering and building practical technology solutions.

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
