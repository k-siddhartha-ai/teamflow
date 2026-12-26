# 🚀 TeamFlow – AI-Powered Intelligent Project Management & Real-Time Developer Collaboration Platform

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - AI and Full Stack Developer, Creator of TeamFlow" width="160" height="160" />

  <h2>TEAMFLOW</h2>

  ### Plan Smarter. Collaborate Faster. Build Better.

  **An AI-powered project management and real-time team collaboration platform.**

  Developed by **[Karne Siddhartha](https://github.com/k-siddhartha-ai)**

  [GitHub](https://github.com/k-siddhartha-ai) ·
  [LinkedIn](https://www.linkedin.com/in/karne-siddhartha-163bb1369/) ·
  [Portfolio](https://k-siddhartha-ai.github.io/portfolio/) ·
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

**TeamFlow** is an AI-powered project management and real-time developer collaboration platform designed to help individuals, development teams, and organizations plan projects, manage tasks, communicate effectively, and improve productivity.

Modern development teams often depend on multiple disconnected applications for project management, communication, file sharing, analytics, and AI assistance.

TeamFlow brings these capabilities together in a unified workspace.

From managing projects through interactive Kanban boards to collaborating through real-time messaging and generating AI-powered documents, TeamFlow aims to simplify the complete project development lifecycle.

**The vision:** Build an intelligent collaboration workspace where project management, team communication, analytics, and AI assistance work together seamlessly.

## 🎯 What Makes TeamFlow Different?

TeamFlow goes beyond traditional CRUD-based project management applications.

| Area | TeamFlow Solution |
|---|---|
| Project Management | Workspaces, projects, tasks, priorities and assignments |
| Collaboration | Real-time messaging, presence and notifications |
| Task Organization | Interactive drag-and-drop Kanban boards |
| Access Management | Role-based access control |
| AI Productivity | AI-powered summaries, task descriptions and assistance |
| Document Generation | AI-assisted PDF and presentation generation |
| Knowledge Assistance | Uploaded document analysis and contextual Q&A |
| Analytics | Project progress, team workload and productivity insights |
| Scalability | Modular architecture and PostgreSQL-backed data management |

## ✨ Core Features

### 1. Authentication & Role-Based Access Control

- Secure user registration and login.
- Password hashing using bcrypt.
- JWT-based authentication.
- Refresh-token management.
- Workspace-level permissions.
- Four user roles:
  - OWNER
  - ADMIN
  - MEMBER
  - VIEWER
- Protected API endpoints.

### 2. Intelligent Project Management

- Create and manage multiple workspaces.
- Organize projects and development tasks.
- Assign tasks to team members.
- Set deadlines, priorities and statuses.
- Track project activity.
- Add task descriptions, comments and attachments.
- Organize tasks through interactive Kanban boards.
- Support concurrent task updates with optimistic concurrency control.

### 3. Real-Time Team Collaboration

- Real-time communication using Socket.IO.
- Project-specific communication rooms.
- Instant task updates across connected clients.
- Online/offline presence indicators.
- Live typing indicators.
- Persistent team messaging.
- Message editing and deletion.
- Emoji reactions.
- Read receipts.
- File and image sharing.
- @Mentions and notifications.
- Reconnection synchronization.

### 4. AI-Powered Assistant

TeamFlow integrates an AI assistant to improve productivity and reduce repetitive work.

Supported AI provider integrations include:

- Google Gemini
- OpenAI-compatible APIs
- OpenRouter
- Groq

Key capabilities:

- Generate project summaries.
- Create task descriptions.
- Assist with project planning.
- Answer questions about project information.
- Generate documents.
- Analyze uploaded documents.
- Generate presentation content.
- Assist with workload optimization.
- Stream AI responses in real time.

### 5. AI Document & Content Generation

- Generate PDF documents.
- Generate PowerPoint presentations.
- Create Markdown documents.
- Generate AI images and thumbnails when supported by the configured provider.
- Upload PDF, DOC, TXT, CSV and JSON files.
- Ask questions about uploaded documents.
- Generate contextual responses using document information.

### 6. Live Web Search Integration

TeamFlow can integrate external search services to provide web-assisted AI responses.

Planned integration:

- Serper-compatible search API.
- External search provider configuration.
- Search-assisted responses.
- Contextual information retrieval.

### 7. Analytics Dashboard

- Project progress tracking.
- Task status distribution.
- Team workload analytics.
- Weekly productivity insights.
- Project velocity.
- Burndown information.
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
    A[React Frontend] --> B[Express API]
    A <--> C[Socket.IO]
    B --> D[Authentication & RBAC]
    B --> E[Project Management]
    B --> F[AI Integration]
    C --> G[Real-Time Collaboration]
    D --> H[(PostgreSQL)]
    E --> H
    G --> H
    F --> I[External AI Providers]
    F --> J[Web Search API]
    F --> H
```

### Architecture Principles

- Modular backend architecture.
- Reusable frontend components.
- Shared API contracts.
- Secure authentication and authorization.
- Real-time event-driven communication.
- Database-backed persistence.
- Provider-independent AI integration.
- Maintainable and testable code.

For more details, see the architecture documentation.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React.js, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| Programming Language | TypeScript, JavaScript |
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
│
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── controllers/
│   │   │   ├── middleware/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   ├── sockets/
│   │   │   └── server.ts
│   │   │
│   │   └── package.json
│   │
│   └── web/
│       ├── src/
│       │   ├── components/
│       │   ├── pages/
│       │   ├── hooks/
│       │   ├── services/
│       │   └── App.tsx
│       │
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
│   └── karne-siddhartha.png
│
├── scripts/
├── docker-compose.yml
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites

Make sure you have installed:

- Node.js 20 or later.
- npm.
- Git.
- Docker Desktop.
- PostgreSQL (or use Docker Compose).

### 1. Clone the Repository

```bash
git clone https://github.com/k-siddhartha-ai/TeamFlow.git

cd TeamFlow
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create your environment file:

```bash
cp .env.example .env
```

For Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required environment variables.

Example:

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

**Security:** Never commit `.env` files, passwords, private API keys or production secrets to GitHub.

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

Open the application:

```text
http://localhost:5173
```

*Note: The commands and environment variables above should match the actual scripts and configuration in the repository.*

---

## 🔌 API Overview

The REST API provides endpoints for:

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

Refer to the API documentation for actual endpoint paths, request formats and response examples.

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

**Important:** Publish exact test counts, coverage percentages, security audit results and performance measurements only after reproducing them against the current committed version.

---

## 🚀 Deployment

The proposed deployment architecture:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | Managed PostgreSQL |
| Source Code | GitHub |
| Containerization | Docker |

Deployment documentation will cover:

- Environment configuration.
- Database migrations.
- Production build.
- CORS configuration.
- API deployment.
- Frontend deployment.
- Real-time WebSocket configuration.

**Live Demo:** [Add your deployed TeamFlow URL]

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

*Update each checkbox according to the actual implementation.*

---

## 📸 Application Screenshots

Visual demonstrations help developers and recruiters understand the product quickly.

Add screenshots of:

1. Landing page.
2. Authentication.
3. Project dashboard.
4. Kanban board.
5. Real-time team chat.
6. Analytics dashboard.
7. AI assistant.
8. AI document generation.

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
- Designing interactive dashboards.
- Implementing automated testing.
- Containerizing applications using Docker.
- Preparing applications for cloud deployment.

---

## 👨‍💻 About the Developer

<div align="center">

  <img src="assets/karne-siddhartha.png" alt="Karne Siddhartha - Software Developer and TeamFlow Creator" width="150" />

  ### Karne Siddhartha

  **AI & Machine Learning Engineer | Full-Stack Developer**

  B.Tech Student | AIML

  Interested in Artificial Intelligence, Machine Learning, Full-Stack Development, Software Engineering and building practical technology solutions.

  [![GitHub](https://img.shields.io/badge/GitHub-k--siddhartha--ai-181717?style=for-the-badge&logo=github)](https://github.com/k-siddhartha-ai)

  [![LinkedIn](https://img.shields.io/badge/LinkedIn-Karne%20Siddhartha-0A66C2?style=for-the-badge&logo=linkedin)](https://www.linkedin.com/in/karne-siddhartha-163bb1369/)

  [![Portfolio](https://img.shields.io/badge/Portfolio-Visit-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white)](https://k-siddhartha-ai.github.io/portfolio/)

  [![Hugging Face](https://img.shields.io/badge/Hugging%20Face-Projects-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)](https://huggingface.co/Siddhartha001)

  [![Email](https://img.shields.io/badge/Email-Contact-EA4335?style=for-the-badge&logo=gmail&logoColor=white)](mailto:karnesiddhartha04@gmail.com)

</div>

---

## 📄 License

This project is licensed under the MIT License.

See the [LICENSE](LICENSE) file for details.

---

<div align="center">

  ### Building Technology That Makes Teams More Productive.

  **Designed and developed by Karne Siddhartha.**

  If you are a developer, recruiter, engineering professional or technology enthusiast, feel free to explore TeamFlow and connect with me.

  ⭐ If you find this project interesting, consider starring the repository.

  **Let's connect, collaborate and build something meaningful!**

</div>
