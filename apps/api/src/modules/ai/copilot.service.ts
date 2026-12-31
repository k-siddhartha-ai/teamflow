import { z } from 'zod';
import { Prisma, type Project } from '@prisma/client';
import { logger } from '../../config/logger';
import { prisma } from '../../db/prisma';
import { AppError } from '../../middleware/error';
import { emitToProject } from '../../realtime/events';
import { invalidateCache } from '../../utils/cache';
import { keyBetween } from '../../utils/fractionalIndex';
import { toTaskDto } from '../../utils/serializers';
import { createProjectMessage } from '../chat/chat.service';
import { logActivity } from '../../utils/activity';
import {
  fallbackSummary,
  fallbackTaskDescription,
  fallbackWorkload,
  getAIProvider,
} from './provider';
import { checkAiRateLimit } from './rateLimit';
import {
  generateAiDocument,
  generateAiImage,
  generateAiPresentation,
  getAiDocumentSummary,
  type AiDocumentDto,
  type AiImageDto,
  type GeneratedDocumentDto,
} from './media.service';
import { contentTokens, liveWebSearch, lookupKnowledge } from './knowledge.service';
import { getEffectiveAiConfig } from './runtimeConfig';

export const copilotAskSchema = z.object({
  projectId: z.string().cuid(),
  prompt: z.string().trim().min(1).max(1500),
  documentId: z.string().cuid().optional(),
});

export interface CopilotMessageDto {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  toolUsed: string | null;
  image?: AiImageDto | null;
  document?: AiDocumentDto | null;
  generatedDocument?: GeneratedDocumentDto | null;
  createdAt: string;
}

export interface CopilotContext {
  project: Project;
  user: { id: string; name: string };
  tasks: Array<{
    id: string;
    number: number;
    title: string;
    description: string | null;
    status: string;
    priority: string;
    storyPoints: number | null;
    dueDate: string | null;
    assignee: string | null;
  }>;
  members: Array<{ id: string; name: string; role: string }>;
}

export async function loadCopilotContext(
  project: Project,
  user: { id: string; name: string },
): Promise<CopilotContext> {
  const [tasks, memberships] = await Promise.all([
    prisma.task.findMany({
      where: { projectId: project.id },
      include: { assignee: { select: { name: true } } },
      orderBy: { number: 'asc' },
      take: 200,
    }),
    prisma.membership.findMany({
      where: { workspaceId: project.workspaceId },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  return {
    project,
    user,
    tasks: tasks.map((t) => ({
      id: t.id,
      number: t.number,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      storyPoints: t.storyPoints,
      dueDate: t.dueDate?.toISOString() ?? null,
      assignee: t.assignee?.name ?? null,
    })),
    members: memberships.map((m) => ({ id: m.user.id, name: m.user.name, role: m.role })),
  };
}

export async function getConversation(projectId: string, userId: string): Promise<CopilotMessageDto[]> {
  const conversation = await prisma.aiConversation.findUnique({
    where: { projectId_userId: { projectId, userId } },
    include: { messages: { orderBy: { createdAt: 'asc' }, take: 40 } },
  });
  return (
    conversation?.messages.map((m) => {
      const meta = (m as { metadata?: unknown }).metadata as
        | { image?: AiImageDto; document?: AiDocumentDto; generatedDocument?: GeneratedDocumentDto }
        | null;
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        toolUsed: m.toolUsed,
        image: meta?.image ?? null,
        document: meta?.document ?? null,
        generatedDocument: meta?.generatedDocument ?? null,
        createdAt: m.createdAt.toISOString(),
      };
    }) ?? []
  );
}

export async function clearConversation(projectId: string, userId: string) {
  await prisma.aiConversation.deleteMany({ where: { projectId, userId } });
}

function dataPayload(ctx: CopilotContext, prompt: string) {
  const total = ctx.tasks.length;
  const done = ctx.tasks.filter((t) => t.status === 'DONE');
  const open = ctx.tasks.filter((t) => t.status !== 'DONE');
  const now = Date.now();
  const overdue = open.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now);
  const urgent = open.filter((t) => t.priority === 'URGENT' || t.priority === 'HIGH');
  const load = ctx.members.map((m) => ({
    ...m,
    openPoints: open
      .filter((t) => t.assignee === m.name)
      .reduce((sum, t) => sum + (t.storyPoints ?? 0), 0),
  }));
  return {
    project: { name: ctx.project.name, key: ctx.project.key },
    prompt,
    totals: { total, done: done.length, open: open.length, overdue: overdue.length, highPriority: urgent.length },
    tasks: ctx.tasks,
    overdue: overdue.map((t) => `${ctx.project.key}-${t.number} ${t.title}`),
    highPriority: urgent.map((t) => `${ctx.project.key}-${t.number} ${t.title} (${t.priority})`),
    workload: load,
    members: ctx.members,
  };
}

type Intent =
  | 'image'
  | 'generate_presentation'
  | 'generate_document'
  | 'document'
  | 'create_task'
  | 'send_chat'
  | 'workload'
  | 'task_description'
  | 'summary'
  | 'project_query'
  | 'general';

const PROJECT_KEYWORDS =
  /\b(sprint|task|board|project|workload|overload|burndown|velocity|assignee|assigned|overdue|team member|to do|in progress|in review|done|roadmap|milestone|ticket|backlog|capacity|deadline)\b|\bTASK-\d+\b|\b(?:MOB|MAI|API|WEB|COL|MET|AI)-\d+\b/i;

const IMAGE_KEYWORDS =
  /\b(generate|create|draw|make|design|paint|render|give me)\b.*\b(image|thumbnail|cover|picture|photo|logo|illustration|poster|banner|art|artwork|diagram|wallpaper|icon|sketch|visual)\b|\b(image|thumbnail|picture|photo|artwork) of\b/i;

const GENERATE_DOC_KEYWORDS =
  /\b(generate|create|write|make|draft|export|prepare|produce|send|give|provide|get)\b.*\b(pdf|document|report|spec|readme|guide|notes|markdown|proposal|whitepaper|handbook|checklist)\b/i;

const GENERATE_PPT_KEYWORDS =
  /\b(generate|create|make|build|draft|prepare|produce|send|give|provide|want|need)\b.*\b(ppt|pptx|presentation|slides?|slide deck)\b|\b\d{1,2}\s+pages?\s+of\b.*\bppt\b/i;

function classifyIntent(prompt: string, hasDocument: boolean): Intent {
  // Presentation/document generation takes priority over image keywords inside the prompt
  // (e.g. "PPT with images in each slide" is still a PPT request).
  if (GENERATE_PPT_KEYWORDS.test(prompt)) return 'generate_presentation';
  if (GENERATE_DOC_KEYWORDS.test(prompt)) return 'generate_document';
  if (IMAGE_KEYWORDS.test(prompt)) return 'image';
  if (hasDocument) return 'document';
  if (/\b(create|add|new)\b.*\btask\b|\bmake a task\b/i.test(prompt)) return 'create_task';
  if (/\b(send|post|share)\b.*\b(chat|team|everyone|channel)\b/i.test(prompt)) return 'send_chat';
  if (/\b(workload|overload|balanc|rebalanc|capacity|who is busy)/i.test(prompt)) return 'workload';
  if (/\b(descri|subtask|break\s?down|write.*for.*task)/i.test(prompt)) return 'task_description';
  if (/\b(summar|status|sprint|progress|overview|report|how are we)/i.test(prompt) && PROJECT_KEYWORDS.test(prompt)) {
    return 'summary';
  }
  if (PROJECT_KEYWORDS.test(prompt)) return 'project_query';
  return 'general';
}

function enforceLineLimit(text: string, prompt: string): string {
  const match = prompt.match(/\b(\d{1,3})\s+lines?\b/i);
  if (!match) return text;
  const limit = Math.min(12, Math.max(1, Number(match[1])));
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  return lines.length > limit ? lines.slice(0, limit).join('\n') : text;
}

function extractTitle(prompt: string, fallbackWords = 4): string {
  const quoted = prompt.match(/["'“]([^"'”]{3,120})["'”]/);
  if (quoted) return quoted[1].trim();
  const after = prompt.match(/(?:create|add|new|make)\s+(?:a\s+)?task\s+(?:called|named|titled|for|to)?\s*(.+)/i);
  if (after) return cleanTitle(after[1]);
  // Strip description-request phrasing: "give me a small description for that JWT auth development"
  const stripped = prompt
    .replace(/^(?:please\s+)?(?:can you\s+)?(?:give(?:\s+me)?|write|generate|create|make|provide(?:\s+me)?|get)\s+/i, '')
    .replace(/^(?:an?\s+|the\s+)?(?:small|short|brief|detailed|concise|one[- ]line)?\s*description\s+(?:for|of|about)\s+/i, '')
    .replace(/^(?:describe|explain|write about|tell me about)\s+/i, '')
    .replace(/^(?:that|this|the)\s+/i, '');
  if (stripped.trim().length >= 3) return cleanTitle(stripped);
  return prompt.split(/\s+/).slice(0, fallbackWords).join(' ');
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/^(?:that|this|the|a|an)\s+/i, '')
    .replace(/\s+(?:in|for|within|of)\s+\d{1,3}\s+lines?\s*$/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface CopilotAnswer {
  content: string;
  toolUsed?: string;
  image?: AiImageDto;
  generatedDocument?: GeneratedDocumentDto;
}

// ---------------------------------------------------------------------------
// Offline general knowledge / conversational assistant (used without API key)
// ---------------------------------------------------------------------------
const KNOWLEDGE_BASE: Array<{ test: RegExp; answer: string }> = [
  {
    test: /\b(hi|hello|hey|good morning|good evening|namaste)\b/i,
    answer: `Hello! I'm **TeamFlow AI**, your real-time assistant for ${'this workspace'} and beyond. I can answer general questions, explain code and concepts, summarize or explain uploaded documents, generate images, and run project actions (create tasks, rebalance workload, post summaries to chat). What would you like to explore?`,
  },
  {
    test: /\b(who are you|what are you|your name|about you|what can you do)\b/i,
    answer:
      'I am **TeamFlow AI**, a streaming AI copilot built into TeamFlow. I work in two modes:\n' +
      '• **With an AI API key:** full open-domain LLM answers (ChatGPT/Gemini-style) with live SSE streaming.\n' +
      '• **Offline mode (default):** grounded project intelligence, coding/concept explanations, document Q&A, and procedural image generation — all without external calls.\n\n' +
      'Try asking a general question, uploading a document with the + button, or asking me to generate an image.',
  },
  {
    test: /\b(who is|about)\s+(karne\s+siddhartha|siddhartha|karne)\b/i,
    answer:
      'I don\'t have personal biographical data about people outside your workspace — **Karne Siddhartha is not listed as a member of this project workspace**.\n\n' +
      'The people I can see in your current team are: {MEMBERS}.\n\n' +
      'If you want a biography, resume summary, or introduction written for Karne Siddhartha, tell me their role, skills, and projects and I\'ll draft one for you — or upload a resume document using the + button and I\'ll summarize it.',
  },
  {
    test: /\b(jwt|json web token|refresh token|authentication|auth)\b/i,
    answer:
      '**JWT (JSON Web Token)** is a signed, stateless credential used for authentication. A typical production setup uses:\n' +
      '• **Access token** (short-lived, e.g. 15 min) sent in the `Authorization: Bearer` header on every request.\n' +
      '• **Refresh token** (long-lived, stored in an httpOnly, SameSite cookie) used to mint a new access token when it expires.\n' +
      '• **Rotation + reuse detection:** every refresh issues a new token and revokes the old one in the same family; replaying a revoked token signals theft and revokes the whole family.\n' +
      '• Passwords are never stored in plain text — hash with bcrypt or Argon2.\n\n' +
      'TeamFlow implements exactly this pattern in `apps/api/src/modules/auth/auth.service.ts`.',
  },
  {
    test: /\b(websocket|socket\.io|real[- ]?time|presence|typing indicator)\b/i,
    answer:
      '**Real-time collaboration** usually uses WebSockets (or Socket.IO, which adds rooms, reconnection, and fallbacks):\n' +
      '• Authenticate the handshake with a JWT.\n' +
      '• Scope broadcasts to **rooms** (e.g. `project:<id>`) after checking membership.\n' +
      '• Track ephemeral presence in memory and broadcast join/leave updates.\n' +
      '• Send `typing:start/stop` with server-side timeouts so indicators never get stuck.\n' +
      '• Reconcile state on reconnect via a REST snapshot + event deduplication.\n\n' +
      'TeamFlow uses this architecture for live boards, chat, read receipts, presence, and streaming AI responses.',
  },
  {
    test: /\b(fractional index|kanban|drag and drop|optimistic concurrency|conflict)\b/i,
    answer:
      '**Fractional indexing** solves Kanban reordering efficiently: each card stores a lexicographically sortable string key (`"V"`, `"V0V"`, `"aF"`) between its neighbors. Moving a card is a **single-row write** — no renumbering siblings.\n\n' +
      'For concurrent edits, add an optimistic `version` column: the client sends the version it read; `UPDATE ... WHERE id = ? AND version = ?` succeeds only if nobody changed the card, otherwise returns `409 Conflict` and the client rolls back. Combine with a serializable transaction when computing positions.',
  },
  {
    test: /\b(react|hooks|usestate|useeffect|typescript|tailwind|vite)\b/i,
    answer:
      '**React + TypeScript** patterns used in production:\n' +
      '• `useState` for local UI state, `useEffect` with cleanup for subscriptions/sockets, `useMemo`/`useCallback` to avoid unnecessary work.\n' +
      '• Shared Zod schemas give end-to-end type safety between frontend and backend.\n' +
      '• Optimistic UI updates make interactions feel instant, with rollback on server rejection.\n' +
      '• Code-split heavy pages with `React.lazy` + `Suspense` (TeamFlow lazy-loads Recharts analytics).',
  },
  {
    test: /\b(postgresql|postgres|sql|index|query|database|prisma|orm)\b/i,
    answer:
      '**PostgreSQL** is a relational database with strong integrity, JSONB, and powerful analytics (`generate_series`, `GROUP BY`, window functions). Good practices:\n' +
      '• Add composite indexes matching your hottest filters, e.g. `Task(projectId, status, position)` for a board column.\n' +
      '• Avoid N+1 queries using `groupBy`, joins, or batched `include`.\n' +
      '• Verify plans with `EXPLAIN ANALYZE` and measure with a load test.\n' +
      '• Prisma ORM provides type-safe queries and migrations on top of Postgres.',
  },
  {
    test: /\b(docker|container|deploy|kubernetes|vercel|render|ci\/cd)\b/i,
    answer:
      '**Containerization & deployment:** Docker packages the app with its runtime so dev and prod behave identically. A typical full-stack setup uses:\n' +
      '• `docker-compose.yml` for local Postgres + API.\n' +
      '• A Dockerfile running migrations (`prisma migrate deploy`) before starting the server.\n' +
      '• CI pipeline: install → typecheck → test → build → audit.\n' +
      '• API + managed DB on Render, static React frontend on Vercel with `VITE_API_URL` pointing to the API.',
  },
  {
    test: /\b(rest api|api design|http|status code|middleware|rbac|authorization)\b/i,
    answer:
      '**Production REST API design:**\n' +
      '• Validate every payload with Zod; return structured error JSON with a request ID.\n' +
      '• Use proper status codes: `400` validation, `401` unauthenticated, `403` forbidden, `404` missing, `409` conflict, `429` rate-limited.\n' +
      '• Enforce RBAC and tenant isolation **server-side** on every route — never trust the client.\n' +
      '• Add rate limiting, security headers (Helmet), CORS allowlist, health & metrics endpoints.',
  },
  {
    test: /\b(ai|llm|prompt|rag|rag|agent|tool call|streaming)\b/i,
    answer:
      '**How production AI assistants work:**\n' +
      '• **Provider abstraction** so you can swap OpenAI/Gemini/OpenRouter without touching app code.\n' +
      '• **Streaming (SSE or WebSockets)** so tokens appear as they are generated instead of waiting for the full answer.\n' +
      '• **Grounding / RAG:** inject only authorized, relevant context (tasks, documents) into the prompt and forbid inventing facts.\n' +
      '• **Structured tool calling:** validate model-requested actions with Zod, check permissions, then execute against your domain services.\n' +
      '• **Guardrails:** rate limits, timeouts, caching, conversation persistence, `AbortController` cancellation, and deterministic fallbacks.',
  },
  {
    test: /\bpython\b/i,
    answer:
      '**Python** is a high-level, interpreted, general-purpose programming language created by Guido van Rossum (1991), known for clean, readable syntax.\n' +
      '• **Paradigms:** procedural, object-oriented, and functional.\n' +
      '• **Strengths:** rapid development, huge standard library, dominant in AI/ML (PyTorch, TensorFlow, scikit-learn), data science (pandas, NumPy), web backends (Django, FastAPI, Flask), and automation.\n' +
      '• **Tradeoff:** dynamically typed and slower than compiled languages like C++/Rust, though C-extension libraries and JITs mitigate this.\n\n' +
      '```python\ndef greet(name: str) -> str:\n    return f"Hello, {name}!"\n\nprint(greet("TeamFlow"))\n```',
  },
  {
    test: /\b(javascript|js|node\.?js|npm)\b/i,
    answer:
      '**JavaScript** is the language of the web browser, and **Node.js** runs it on the server using the V8 engine.\n' +
      '• Browser: DOM, events, ES modules, async/await, fetch.\n' +
      '• Node.js: Express/Fastify APIs, file system, streams, Socket.IO, npm ecosystem.\n' +
      '• TypeScript adds static types on top of JS and is the standard for large teams.\n' +
      '```js\nconst res = await fetch("/api/tasks");\nconst { data } = await res.json();\n```',
  },
  {
    test: /\b(java|spring boot|jvm)\b/i,
    answer:
      '**Java** is a statically typed, object-oriented language running on the JVM ("write once, run anywhere"). Common in enterprise backends, Android, and large distributed systems. Key concepts: JVM bytecode, garbage collection, interfaces/abstract classes, collections, multithreading, and Spring Boot for REST APIs.',
  },
  {
    test: /\b(sql|mysql|postgres|join|database normal|index)\b/i,
    answer:
      '**SQL** is the standard language for relational databases. Key concepts:\n' +
      '• `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `WHERE`, `GROUP BY`, `ORDER BY`, `LIMIT`\n' +
      '• **JOINs:** INNER (matching rows), LEFT (all left rows), RIGHT, FULL OUTER\n' +
      '• **Indexes:** B-trees speed up lookups at the cost of slower writes; composite indexes follow leftmost-prefix rules\n' +
      '• **Normalization** reduces duplication; **transactions (ACID)** guarantee consistency.\n' +
      '```sql\nSELECT u.name, COUNT(t.id) AS open_tasks\nFROM "User" u LEFT JOIN "Task" t ON t."assigneeId" = u.id AND t.status <> \'DONE\'\nGROUP BY u.id, u.name;\n```',
  },
  {
    test: /\b(machine learning|deep learning|neural network|llm|transformer|ai model|data science)\b/i,
    answer:
      '**Machine Learning** teaches models patterns from data instead of hard-coded rules:\n' +
      '• **Supervised:** labeled data (classification, regression) — linear models, trees, XGBoost, neural nets.\n' +
      '• **Unsupervised:** clustering (k-means), dimensionality reduction (PCA).\n' +
      '• **Deep Learning:** multi-layer neural networks (CNNs for vision, RNNs/Transformers for sequences).\n' +
      '• **LLMs:** Transformer-based models pre-trained on text, fine-tuned/aligned with RLHF, used via prompting, RAG, and tool calling.\n' +
      '• Always split train/validation/test, watch for overfitting, and evaluate with appropriate metrics (F1, precision/recall, RMSE).',
  },
  {
    test: /\b(git|github|branch|merge|rebase|commit|pull request)\b/i,
    answer:
      '**Git** is a distributed version-control system. Common workflow:\n' +
      '• `git checkout -b feature/x` → make changes → `git add .` → `git commit -m "..." `\n' +
      '• `git push origin feature/x` → open a **Pull Request** → review → merge.\n' +
      '• `git merge` preserves history; `git rebase` rewrites commits for a linear history.\n' +
      '• Resolve conflicts by editing conflicted files, then `git add` + `git commit`.',
  },
  {
    test: /\b(data structure|algorithm|big o|sorting|binary search|hash map|tree|graph)\b/i,
    answer:
      '**Core data structures & complexity:**\n' +
      '• Array O(1) access, O(n) insert; Linked List O(1) insert at known node.\n' +
      '• Hash Map/Set O(1) average lookup, O(n) worst case.\n' +
      '• Binary Search Tree O(log n) balanced; Heap O(log n) push/pop for priority queues.\n' +
      '• Graphs: BFS/DFS, Dijkstra (shortest path), topological sort.\n' +
      '• Sorting: Quick O(n log n) avg, Merge O(n log n) stable, Heap O(n log n).\n' +
      '• Binary Search: O(log n) on sorted arrays — a must-know interview pattern.',
  },
  {
    test: /\b(html|css|flexbox|grid|responsive|tailwind)\b/i,
    answer:
      '**HTML** defines structure; **CSS** defines presentation; **Tailwind CSS** provides utility classes for rapid, consistent styling.\n' +
      '• **Flexbox** for 1D layouts (rows/columns), **CSS Grid** for 2D layouts.\n' +
      '• Responsive design uses media queries, fluid widths (`max-w-*`), and mobile-first breakpoints (`sm:`, `md:`, `lg:`).\n' +
      '• Accessibility: semantic tags, alt text, labels, keyboard focus, color contrast.',
  },
  {
    test: /\b(rest|graphql|api|http|get post put patch delete|status code)\b/i,
    answer:
      '**REST APIs** use HTTP methods on resources: `GET` (read), `POST` (create), `PUT` (replace), `PATCH` (partial update), `DELETE` (remove).\n' +
      '• Status codes: `200` OK, `201` Created, `204` No Content, `400` Bad Request, `401` Unauthenticated, `403` Forbidden, `404` Not Found, `409` Conflict, `429` Rate Limited, `500` Server Error.\n' +
      '• **GraphQL** lets clients request exactly the fields they need via a typed schema, at the cost of query complexity/caching challenges.',
  },
  {
    test: /\b(operating system|os|process|thread|deadlock|virtual memory|cpu scheduling)\b/i,
    answer:
      '**Operating Systems** manage hardware and processes:\n' +
      '• Process = isolated address space; Thread = shared memory execution unit within a process.\n' +
      '• CPU scheduling: FCFS, SJF, Round Robin, Priority, Multilevel Queue.\n' +
      '• Deadlock needs 4 conditions: mutual exclusion, hold-and-wait, no preemption, circular wait.\n' +
      '• Virtual memory maps virtual addresses to physical frames via page tables; TLB caches translations.',
  },
  {
    test: /\b(computer network|tcp|udp|dns|https|tls|osi|http\/2)\b/i,
    answer:
      '**Networking essentials:**\n' +
      '• **TCP:** reliable, ordered, connection-oriented (3-way handshake, retransmission, congestion control).\n' +
      '• **UDP:** fast, connectionless, no delivery guarantee (used in gaming, video, DNS).\n' +
      '• **DNS** resolves domain names to IPs; **HTTPS = HTTP + TLS** encryption.\n' +
      '• WebSockets provide a persistent full-duplex TCP connection for real-time apps.',
  },
  {
    test: /\b(system design|scalab|load balancer|cache|microservice|sharding|cdn|rate limit)\b/i,
    answer:
      '**System design building blocks:**\n' +
      '• **Load balancer** distributes traffic across stateless API replicas.\n' +
      '• **Cache (Redis/CDN)** reduces DB load; watch invalidation, TTL, and stampedes.\n' +
      '• **Database scaling:** read replicas, partitioning/sharding, proper indexes, connection pooling.\n' +
      '• **Async jobs/queues** (BullMQ/Kafka) decouple slow work (emails, notifications).\n' +
      '• **Rate limiting, observability (logs/metrics/traces), and graceful degradation** keep production reliable.',
  },
  {
    test: /\b(docker|kubernetes|k8s|container|ci\/cd|devops|aws|gcp|azure|cloud)\b/i,
    answer:
      '**Containers & Cloud:** Docker packages an app + dependencies into an image that runs identically everywhere; Kubernetes orchestrates containers (scaling, rollouts, self-healing). CI/CD pipelines (GitHub Actions) run typecheck → tests → build → deploy. Cloud providers offer managed Postgres, object storage (S3), serverless functions, and queues.',
  },
  {
    test: /\b(agile|scrum|sprint|kanban|story point|velocity|burndown)\b/i,
    answer:
      '**Agile delivery:** work is broken into small user stories estimated in **story points**. A **sprint** is a fixed timebox (1–2 weeks) with a goal. **Velocity** = points completed per sprint; **burndown** charts remaining work over time; **Kanban** visualizes flow (To Do → In Progress → Review → Done) and limits work-in-progress to reduce cycle time.',
  },
  {
    test: /\b(interview|resume|project idea|portfolio|top company|google|faang)\b/i,
    answer:
      'To make a full-stack project stand out to top companies, emphasize **engineering depth over feature count**:\n' +
      '• A genuinely hard problem solved well (concurrent drag-and-drop with fractional indexing + optimistic concurrency).\n' +
      '• Security proof (server-side RBAC + cross-tenant IDOR tests).\n' +
      '• Real-time architecture (authenticated rooms, presence, streaming AI).\n' +
      '• Measured performance (EXPLAIN ANALYZE, p95 load-test numbers, test coverage, 0 audit vulnerabilities).\n' +
      '• Written architecture & tradeoff docs so you can defend every decision in an interview.\n\n' +
      'TeamFlow is designed around exactly these pillars — check `docs/ARCHITECTURE.md` for the interview Q&A.',
  },
];

function answerGeneral(prompt: string, ctx: CopilotContext): CopilotAnswer {
  // Short member-role queries like "sam role", "what is Priya's role", "role of Alex"
  const roleMatch = prompt.match(/\b(?:role of|what(?:'s| is) the role of|what(?:'s| is))\s+([A-Za-z]+)(?:'s)?\s+role\b/i) ??
    prompt.match(/^\s*([A-Za-z]+)\s+role\s*\??$/i);
  if (roleMatch) {
    const name = roleMatch[1].toLowerCase();
    const member = ctx.members.find((m) => m.name.toLowerCase().includes(name) || name.includes(m.name.split(' ')[0].toLowerCase()));
    if (member) {
      const assigned = ctx.tasks.filter((t) => t.assignee === member.name);
      return {
        content: `**${member.name}** is a **${member.role}** in ${ctx.project.name}'s workspace, with ${assigned.length} assigned task(s) (${assigned.filter((t) => t.status !== 'DONE').reduce((s, t) => s + (t.storyPoints ?? 0), 0)} open story points).`,
        toolUsed: 'member_lookup',
      };
    }
  }

  // Identity / greeting / direct knowledge matches
  for (const entry of KNOWLEDGE_BASE) {
    if (!entry.test.test(prompt)) continue;
    const text = entry.answer
      .replace('{MEMBERS}', ctx.members.map((m) => `${m.name} (${m.role})`).join(', ') || 'none yet')
      .replace("${'this workspace'}", ctx.project.name);
    return { content: text, toolUsed: 'general_assistant' };
  }

  // Simple arithmetic evaluation (safe, no eval)
  const math = prompt.match(/^\s*([\d\s+\-*/().]+)\s*[=?]?\s*$/);
  if (math && /[+\-*/]/.test(math[1])) {
    try {
      const sanitized = math[1].replace(/[^0-9+\-*/().\s]/g, '');
      // Function constructor is restricted to numeric expression characters validated above.
      const result = Function(`"use strict"; return (${sanitized})`)() as number;
      if (Number.isFinite(result)) {
        return { content: `**${sanitized.trim()} = ${Math.round(result * 10000) / 10000}**`, toolUsed: 'calculator' };
      }
    } catch {
      // fall through
    }
  }

  // Ask about a named person in the workspace
  const personQuery = prompt.match(/\b(?:who is|tell me about|what does)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/);
  if (personQuery) {
    const name = personQuery[1].toLowerCase();
    const member = ctx.members.find(
      (m) => m.name.toLowerCase().includes(name) || name.split(' ').some((part) => m.name.toLowerCase().includes(part)),
    );
    if (member) {
      const assigned = ctx.tasks.filter((t) => t.assignee === member.name);
      return {
        content:
          `**${member.name}** is a **${member.role}** in ${ctx.project.name}'s workspace.\n` +
          `• Assigned ${assigned.length} task(s) in this project: ${assigned.slice(0, 5).map((t) => `${ctx.project.key}-${t.number} ${t.title}`).join('; ') || 'none currently'}.\n` +
          `• Open story points: ${assigned.filter((t) => t.status !== 'DONE').reduce((s, t) => s + (t.storyPoints ?? 0), 0)}.`,
        toolUsed: 'member_lookup',
      };
    }
  }

  // Honest offline answer for open-domain questions
  return {
    content:
      `I received your question: **"${prompt.slice(0, 140)}"**.\n\n` +
      `I'm currently running in **offline mode** (no \`AI_API_KEY\` configured), so my open-domain knowledge is limited to the built-in engineering/resume knowledge base, project data, document analysis, and image generation.\n\n` +
      `**To get full ChatGPT/Gemini-quality answers to any question**, add \`AI_API_KEY="your-key"\` to \`.env\` and restart — responses will stream live from the configured LLM.\n\n` +
      `In the meantime, I can:\n` +
      `• Explain software concepts (JWT, React, Postgres, Docker, REST, AI systems, Kanban concurrency)\n` +
      `• Analyze your live project (${ctx.tasks.length} tasks, ${ctx.members.length} members)\n` +
      `• Summarize or explain an uploaded document (use the **+** button)\n` +
      `• Generate an image from any prompt (e.g. "generate an image of a sunset over mountains")`,
    toolUsed: 'offline_general',
  };
}

function extractDocumentSection(text: string, keyword: string): string[] | null {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const headings = /^(skills|technical skills|experience|work experience|education|projects|certifications|summary|professional summary|about)\b/i;
  let capturing = false;
  const found: string[] = [];
  for (const line of lines) {
    if (headings.test(line)) {
      capturing = new RegExp(keyword, 'i').test(line);
      if (capturing) continue;
    }
    if (capturing) {
      if (found.length >= 12) break;
      found.push(line);
    }
  }
  return found.length > 0 ? found : null;
}

function answerDocument(doc: { filename: string; mimeType: string; textContent: string }, prompt: string): CopilotAnswer {
  const text = doc.textContent;
  const words = text.split(/\s+/).filter(Boolean);
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const p = prompt.toLowerCase();
  const sectionMatch = p.match(/\b(skills|experience|education|projects|certifications|summary)\b/);
  if (sectionMatch) {
    const section = extractDocumentSection(text, sectionMatch[1]);
    if (section) {
      return {
        content: `**${sectionMatch[1].toUpperCase()} from ${doc.filename}**\n${section.map((l) => `• ${l}`).join('\n')}`,
        toolUsed: 'document_qa',
      };
    }
  }

  const isSpecificQuestion = /\b(what\s+(?:skills|experience|education|projects|role|company|year|name|is|are)|which|who|when|where|how many|list)\b/i.test(prompt);
  if (!isSpecificQuestion && /\b(summar|explain|overview|what is this|key points|main idea|about)\b/i.test(p)) {
    const sentences = text
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 25);
    const highlights = sentences.slice(0, 6).map((s) => `• ${s.slice(0, 260)}`);
    return {
      content:
        `**Document analysis: ${doc.filename}**\n` +
        `• Type: ${doc.mimeType} · ${words.length} words · ${lines.length} lines\n\n` +
        `**Summary / key excerpts**\n${highlights.join('\n') || '• No readable text found in this document.'}\n\n` +
        `Ask a specific question about this document for a targeted answer.`,
      toolUsed: 'document_summary',
    };
  }

  // Keyword-grounded Q&A over document paragraphs
  const keywords = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !['what', 'does', 'this', 'document', 'explain', 'about', 'tell', 'that', 'with', 'from', 'your', 'have', 'listed', 'are', 'skills'].includes(w));
  const paragraphs = text.split(/\n\s*\n|\n/).map((s) => s.trim()).filter((s) => s.length > 15);
  const scored = paragraphs
    .map((para) => ({ para, score: keywords.filter((k) => para.toLowerCase().includes(k)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  if (scored.length > 0) {
    return {
      content:
        `**From ${doc.filename}** — based on your question "${prompt.slice(0, 100)}":\n\n` +
        scored.map((s) => `• ${s.para.slice(0, 400)}`).join('\n\n'),
      toolUsed: 'document_qa',
    };
  }

  // Fallback: first meaningful chunk + stats
  return {
    content:
      `**${doc.filename}** contains ${words.length} words. I couldn't find an exact phrase match for "${prompt.slice(0, 80)}" in the extracted text.\n\n` +
      `**Opening excerpt:**\n${text.slice(0, 600)}`,
    toolUsed: 'document_qa',
  };
}

// ---------------------------------------------------------------------------
// Project-aware tool handling
// ---------------------------------------------------------------------------
async function answerProjectIntent(
  ctx: CopilotContext,
  prompt: string,
  intent: Exclude<Intent, 'image' | 'document' | 'general'>,
): Promise<CopilotAnswer> {
  const data = dataPayload(ctx, prompt);

  if (intent === 'create_task') {
    const title = extractTitle(prompt);
    if (title.length < 2) {
      return { content: 'Please tell me the task title, e.g. "Create a task called Add offline sync".' };
    }
    const generated = fallbackTaskDescription({
      title,
      context: `Requested by ${ctx.user.name} in ${ctx.project.name}`,
    });
    const last = await prisma.task.findFirst({
      where: { projectId: ctx.project.id, status: 'TODO' },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    const maxNumber = await prisma.task.aggregate({
      where: { projectId: ctx.project.id },
      _max: { number: true },
    });
    const created = await prisma.task.create({
      data: {
        projectId: ctx.project.id,
        number: (maxNumber._max.number ?? 0) + 1,
        title,
        description: generated.description,
        priority: generated.suggestedPriority,
        storyPoints: generated.estimatedPoints,
        position: keyBetween(last?.position ?? null, null),
        reporterId: ctx.user.id,
      },
      include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
    });
    invalidateCache(`analytics:${ctx.project.id}`);
    emitToProject(ctx.project.id, 'task:created', { task: toTaskDto(created), actorId: ctx.user.id });
    await logActivity({
      workspaceId: ctx.project.workspaceId,
      projectId: ctx.project.id,
      taskId: created.id,
      actorId: ctx.user.id,
      action: 'CREATED',
      metadata: { title, key: `${ctx.project.key}-${created.number}`, via: 'AI Copilot' },
    });
    return {
      content:
        `Created **${ctx.project.key}-${created.number}: ${title}** in To Do with ${generated.estimatedPoints} pts (${generated.suggestedPriority}) and an AI-generated description.\n` +
        `Acceptance criteria:\n${generated.acceptanceCriteria.map((c) => `• ${c}`).join('\n')}`,
      toolUsed: 'create_task',
    };
  }

  if (intent === 'send_chat') {
    const summary = fallbackSummary(data as unknown as Record<string, unknown>);
    const text = `${summary.headline} — ${summary.summary}`;
    const message = await createProjectMessage(ctx.project, ctx.user.id, `📋 ${text}`);
    emitToProject(ctx.project.id, 'chat:message', message);
    return {
      content: `Posted the live project summary to **#${ctx.project.key.toLowerCase()}-general** so everyone in the project received it:\n\n${text}`,
      toolUsed: 'send_to_chat',
    };
  }

  if (intent === 'workload') {
    const result = fallbackWorkload(data as unknown as Record<string, unknown>);
    if (/\b(apply|rebalance|fix|reassign)\b/i.test(prompt) && result.suggestions[0]) {
      const s = result.suggestions[0];
      const updated = await prisma.task.update({
        where: { id: s.taskId },
        data: { assigneeId: s.toMemberId, version: { increment: 1 } },
        include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
      });
      invalidateCache(`analytics:${ctx.project.id}`);
      emitToProject(ctx.project.id, 'task:updated', { task: toTaskDto(updated), actorId: ctx.user.id });
      return {
        content: `Applied the rebalancing suggestion: reassigned **${ctx.project.key}-${updated.number}: ${s.taskTitle}** from ${s.fromMember ?? 'Unassigned'} to **${s.toMember}** (${s.impactPoints} pts). ${result.notes}`,
        toolUsed: 'apply_workload_suggestion',
      };
    }
    const lines = (data.workload as Array<{ name: string; openPoints: number }>)
      .map((m) => `• ${m.name}: ${m.openPoints} open pts`)
      .join('\n');
    return {
      content:
        `**Workload across ${ctx.members.length} members**\n${lines}\n\n` +
        (result.suggestions[0]
          ? `**Suggestion:** move "${result.suggestions[0].taskTitle}" to ${result.suggestions[0].toMember} (${result.suggestions[0].reason}).\nSay "apply suggestion" to execute it.`
          : result.notes),
      toolUsed: 'analyze_workload',
    };
  }

  if (intent === 'task_description') {
    const taskRef = prompt.match(/\bTASK[-\s#]?(\d{1,4})\b/i);
    const matched = taskRef ? ctx.tasks.find((t) => t.number === Number(taskRef[1])) : undefined;
    const title = matched ? matched.title : extractTitle(prompt, 8);
    const lineMatch = prompt.match(/\b(\d{1,3})\s+lines?\b/i);
    const requestedLines = lineMatch ? Math.min(10, Math.max(1, Number(lineMatch[1]))) : null;
    const short = /\b(small|short|brief|one[- ]line|concise)\b/i.test(prompt);
    const desc = fallbackTaskDescription({ title });
    const body = short
      ? `**${title}** — ${desc.description.split('.')[0]}.`
      : `**Description for "${title}"**\n${desc.description}`;
    let output = short
      ? body
      : `${body}\n\n**Acceptance criteria**\n${desc.acceptanceCriteria.map((c) => `• ${c}`).join('\n')}`;
    if (requestedLines) {
      const pool = [body, ...desc.acceptanceCriteria.map((c) => `• ${c}`)];
      output = pool.slice(0, requestedLines).join('\n');
    }
    return { content: output, toolUsed: 'task_description' };
  }

  if (intent === 'summary') {
    const s = fallbackSummary(data as unknown as Record<string, unknown>);
    return {
      content:
        `**${s.headline}**\n${s.summary}\n\n` +
        (s.highlights.length ? `**Highlights**\n${s.highlights.map((x) => `• ${x}`).join('\n')}\n\n` : '') +
        (s.risks.length ? `**Risks**\n${s.risks.map((x) => `• ${x}`).join('\n')}\n\n` : '') +
        (s.nextSteps.length ? `**Next steps**\n${s.nextSteps.map((x) => `• ${x}`).join('\n')}` : ''),
      toolUsed: 'project_summary',
    };
  }

  // project_query
  const totals = data.totals;
  if (/\b(overdue|late|due)\b/i.test(prompt)) {
    return {
      content:
        totals.overdue === 0
          ? `No overdue tasks in **${ctx.project.name}** right now.`
          : `**${totals.overdue} overdue open task(s):**\n${(data.overdue as string[]).map((x) => `• ${x}`).join('\n')}`,
      toolUsed: 'query_tasks',
    };
  }
  if (/\b(high|urgent|priority|block|risk)\b/i.test(prompt)) {
    return {
      content:
        `**${totals.highPriority} high/urgent open task(s)** and ${totals.overdue} overdue:\n` +
        (data.highPriority as string[]).slice(0, 8).map((x) => `• ${x}`).join('\n'),
      toolUsed: 'query_tasks',
    };
  }
  const byStatus = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'].map(
    (s) => `• ${s}: ${ctx.tasks.filter((t) => t.status === s).length}`,
  );
  return {
    content: `**${ctx.project.name}** has ${totals.total} tasks (${totals.done} done, ${totals.open} open, ${totals.overdue} overdue):\n${byStatus.join('\n')}`,
    toolUsed: 'query_tasks',
  };
}

/** Streams an LLM response token-by-token (SSE) when a real API key is configured. */
export async function streamRealLLM(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onChunk: (delta: string) => void,
  signal: AbortSignal,
  opts?: { baseUrl?: string; model?: string; apiKey?: string; timeoutMs?: number },
): Promise<string> {
  const cfg = getEffectiveAiConfig();
  const baseUrl = opts?.baseUrl ?? cfg.aiBaseUrl;
  const model = opts?.model ?? cfg.aiModel;
  const apiKey = opts?.apiKey ?? cfg.aiApiKey;
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.3 }),
    signal: opts?.timeoutMs ? AbortSignal.any([signal, AbortSignal.timeout(opts.timeoutMs)]) : signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    if (res.status === 402 || detail.includes('FREE_LIMIT')) {
      throw new Error('FREE_AI_QUOTA_COOLDOWN');
    }
    throw new Error(`AI provider HTTP ${res.status}: ${detail.slice(0, 120)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    for (const line of buffer.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      const payload = line.slice(6).trim();
      if (payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          full += delta;
          onChunk(delta);
        }
      } catch {
        // Ignore partial SSE frames
      }
    }
    buffer = buffer.split('\n').at(-1) ?? '';
  }
  const trimmed = full.trim();
  if (
    trimmed.length < 25 ||
    /^!\[[^\]]*\]\(https?:\/\/[^)]+\)\s*$/.test(trimmed) ||
    /^[\s\-*_#`>]+$/.test(trimmed)
  ) {
    throw new Error('EMPTY_OR_INVALID_AI_STREAM');
  }
  return full;
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error('ABORTED'));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('ABORTED'));
      },
      { once: true },
    );
  });
}

export async function handleCopilotAsk(params: {
  project: Project;
  user: { id: string; name: string };
  prompt: string;
  documentId?: string;
  signal: AbortSignal;
  onStart: () => void;
  onChunk: (delta: string) => void;
}): Promise<{
  message: CopilotMessageDto;
  toolUsed: string | null;
  provider: string;
  fallback: boolean;
}> {
  const { project, user, prompt, documentId, signal, onStart, onChunk } = params;
  checkAiRateLimit(user.id);

  const conversation = await prisma.aiConversation.upsert({
    where: { projectId_userId: { projectId: project.id, userId: user.id } },
    update: { updatedAt: new Date() },
    create: { projectId: project.id, userId: user.id },
  });
  const userMsg = await prisma.aiMessage.create({
    data: { conversationId: conversation.id, role: 'USER', content: prompt },
  });

  const ctx = await loadCopilotContext(project, user);
  const document = documentId ? await getAiDocumentSummary(documentId, project.id) : null;
  const intent = classifyIntent(prompt, Boolean(document));
  onStart();
  try {
    await sleep(180, signal);
  } catch {
    return {
      message: { id: userMsg.id, role: 'USER', content: prompt, toolUsed: null, createdAt: userMsg.createdAt.toISOString() },
      toolUsed: null,
      provider: 'cancelled',
      fallback: false,
    };
  }

  const provider = getAIProvider();
  const cfg = getEffectiveAiConfig();
  // Prefer the user's configured key; otherwise use the free no-key streaming LLM.
  const llmOpts = cfg.aiApiKey
    ? { baseUrl: cfg.aiBaseUrl, model: cfg.aiModel, apiKey: cfg.aiApiKey, timeoutMs: 30_000 }
    : { baseUrl: cfg.freeBaseUrl, model: cfg.freeModel, timeoutMs: 30_000 };
  const llmProviderName = cfg.aiApiKey ? cfg.aiModel : 'free-llm';
  let activeProvider = llmProviderName;
  let content = '';
  let toolUsed: string | undefined;
  let image: AiImageDto | null = null;
  let generatedDocument: GeneratedDocumentDto | null = null;
  let usedFallback = false;
  let streamedFromLLM = false;
  // Perplexity-style grounded retrieval: verify factual questions against encyclopedic sources first.
  const knowledge = !document && intent === 'general' ? await lookupKnowledge(prompt) : null;
  const asksCurrentData = /\b(current|today|right now|latest|live|price of|cost of|rate of|stock price|weather|news)\b/i.test(prompt);
  // When the user connected a live search key, use it for current questions AND any general
  // question not already covered by curated knowledge.
  const shouldSearch =
    Boolean(cfg.searchApiKey) &&
    (asksCurrentData || intent === 'general');
  const liveResults = shouldSearch ? await liveWebSearch(prompt) : null;
  const factualQuestion =
    !asksCurrentData &&
    /^(?:who|what|which|when|where|define|definition|father of|tell me about)\b/i.test(prompt.trim());

  try {
    if (intent === 'image') {
      image = await generateAiImage({ projectId: project.id, userId: user.id, prompt });
      content = `Here's an image generated for **"${prompt.slice(0, 120)}"** (${image.provider}).`;
      toolUsed = 'generate_image';
    } else if (intent === 'generate_presentation') {
      const slideMatch = prompt.match(/\b(\d{1,2})\s+(?:pages?|slides?)\b/i);
      const slides = slideMatch ? Number(slideMatch[1]) : 5;
      generatedDocument = await generateAiPresentation({ projectId: project.id, userId: user.id, prompt, slides });
      content = `Created **${generatedDocument.title}** (.pptx). Download the presentation below and open it in PowerPoint, Google Slides, or LibreOffice.`;
      toolUsed = 'generate_presentation';
    } else if (intent === 'generate_document') {
      const format = /\b(word document|\.docx|docx|\.doc|word file|ms word)\b/i.test(prompt)
        ? 'docx'
        : /\b(markdown|\.md)\b/i.test(prompt)
          ? 'md'
          : /\b(\.txt|plain text)\b/i.test(prompt)
            ? 'txt'
            : 'pdf';
      const pageMatch = prompt.match(/\b(\d{1,2})\s+pages?\b/i);
      generatedDocument = await generateAiDocument({
        projectId: project.id,
        userId: user.id,
        prompt,
        format,
        pages: pageMatch ? Number(pageMatch[1]) : undefined,
      });
      content = `Generated **${generatedDocument.title}** (${format.toUpperCase()}, ${generatedDocument.provider}). Use the download button below to save it.`;
      toolUsed = 'generate_document';
    } else if (asksCurrentData && !liveResults && !cfg.aiApiKey) {
      activeProvider = 'offline-honest';
      toolUsed = 'live_data_unavailable';
      content =
        `I don't have a verified **live data feed** connected for "${prompt.slice(0, 120)}", so I won't guess current prices or breaking news.\n\n` +
        `To enable real-time web answers, set \`SEARCH_API_URL\` + \`SEARCH_API_KEY\` (Serper-compatible Google Search) or \`AI_API_KEY\` in \`.env\` and restart — TeamFlow will then ground current questions in live search results.\n\n` +
        `I can still answer historical, conceptual, project, document, and coding questions accurately offline.`;
    } else if (!document && /\b(resume|document|above|cv)\b/i.test(prompt) && intent === 'general') {
      activeProvider = 'document-guidance';
      toolUsed = 'document_request';
      content =
        'I don\'t see an uploaded document attached to this question. Please click the **+** button in the composer, upload your PDF/document, and ask again — I will then answer specifically from its contents (skills, objective, experience, education, or any other detail).';
    } else if (knowledge && factualQuestion && !cfg.aiApiKey && !cfg.searchApiKey) {
      // Only short-circuit to Wikipedia when no live LLM/search provider is configured.
      // With a configured LLM or search key, answer with grounded live retrieval instead
      // of generic encyclopedic headers or disambiguation pages.
      activeProvider = knowledge.source === 'structured' ? 'curated-structured' : 'wikipedia-live';
      toolUsed = 'knowledge_lookup';
      content =
        knowledge.structured ??
        `**${knowledge.title}**\n${knowledge.extract}\n\nSource: [${knowledge.source === 'wikipedia' ? 'Wikipedia' : 'Curated reference'}](${knowledge.url})`;
    } else if (
      // On the free tier, project-scoped formatting is more reliable via deterministic tools;
      // general questions, document Q&A, and task descriptions with a real key use the LLM.
      (cfg.aiApiKey ||
        (intent !== 'task_description' &&
          !(intent === 'summary' && /\b\d{1,3}\s+lines?\b/i.test(prompt)) &&
          intent !== 'project_query')) &&
      intent !== 'create_task' &&
      intent !== 'send_chat' &&
      !/\b(apply|rebalance)\b/i.test(prompt)
    ) {
      // Stream from real LLM for EVERY conversational/document/description question.
      const history = await prisma.aiMessage.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
        take: 6,
      });
      const system =
        'You are TeamFlow AI, a helpful, accurate AI assistant comparable to ChatGPT, Gemini, and Perplexity. ' +
        'Answer the user\'s ACTUAL latest question directly and correctly — never answer a different question from earlier in the conversation. ' +
        'Use the optional live project context and uploaded document ONLY when relevant to the question — ' +
        'never force project statistics into an unrelated answer. Never invent biographical facts about people. ' +
        'If asked for a short or small description, keep it to 1-2 crisp sentences. ' +
        'Never append "Suggested:" priority or story-point lines to task descriptions. ' +
        'For document questions, quote or paraphrase only what the document actually says. ' +
        'Use clean, concise Markdown with bullets where helpful. ' +
        'Do NOT output image markdown links or URLs unless the user explicitly asks for one. ' +
        'If "liveWebResults" are provided, answer current questions using ONLY those results and cite them. ' +
        'If the question asks for current prices/news and no liveWebResults exist, clearly state you cannot verify live data rather than guessing or citing outdated historical events.';
      const contextBlock = {
        note: 'Optional context — use only if relevant to the question',
        project: dataPayload(ctx, prompt),
        uploadedDocument: document
          ? { filename: document.filename, textContent: document.textContent.slice(0, 45_000) }
          : undefined,
        encyclopediaContext: knowledge
          ? { title: knowledge.title, extract: knowledge.extract, url: knowledge.url }
          : undefined,
        liveWebResults: liveResults ?? undefined,
      };
      const messages = [
        { role: 'system' as const, content: system },
        {
          role: 'user' as const,
          content: `Context (optional):\n\`\`\`json\n${JSON.stringify(contextBlock)}\n\`\`\`\n\nQuestion: ${prompt}`,
        },
        // Include prior turns only for genuine follow-ups, so independent factual
        // questions never inherit context from an unrelated earlier question.
        ...(/\b(it|its|they|them|that|this|above|previous|elaborate|more|continue|why|how)\b/i.test(prompt)
          ? history
          : [])
          .reverse()
          .filter((m) => m.id !== userMsg.id && !m.content.includes('[Could not extract text'))
          // Never leak a previously uploaded document's contents into unrelated questions.
          .filter((m) => {
            const mentionsDoc = /\b(resume|from the document|from your document|from document|above resume|cv)\b/i.test(m.content);
            const asksAboutDoc = /\b(resume|document|above|cv|objective|skills of|internship)\b/i.test(prompt) || Boolean(document);
            return !mentionsDoc || asksAboutDoc;
          })
          .filter((m) => contentTokens(m.content).some((t) => contentTokens(prompt).includes(t)))
          .slice(-2)
          .map((m) => ({ role: m.role.toLowerCase() as 'user' | 'assistant', content: m.content.slice(0, 800) })),
      ];
      content = await streamRealLLM(messages, onChunk, signal, llmOpts);
      streamedFromLLM = true;
      toolUsed = document
        ? 'llm_document_qa'
        : intent === 'general'
          ? 'llm_general'
          : intent === 'task_description'
            ? 'llm_task_description'
            : 'llm_stream';
    } else {
      const answer = await answerProjectIntent(
        ctx,
        prompt,
        intent as Exclude<Intent, 'image' | 'generate_presentation' | 'generate_document' | 'document' | 'general'>,
      );
      content = answer.content;
      toolUsed = answer.toolUsed;
      if (!streamedFromLLM && !image && !generatedDocument && activeProvider === llmProviderName && !cfg.aiApiKey) {
        activeProvider = provider.name;
      }
    }

    content = enforceLineLimit(content, prompt);
    if (!streamedFromLLM) {
      for (const word of content.split(/(\s+)/)) {
        await sleep(12, signal);
        onChunk(word);
      }
    }
  } catch (error) {
    if ((error as Error).message === 'ABORTED' || signal.aborted) {
      return {
        message: {
          id: `cancelled-${Date.now()}`,
          role: 'ASSISTANT',
          content: '(generation stopped)',
          toolUsed: null,
          createdAt: new Date().toISOString(),
        },
        toolUsed: null,
        provider: activeProvider,
        fallback: false,
      };
    }
    const quotaCooldown = (error as Error).message === 'FREE_AI_QUOTA_COOLDOWN';
    logger.warn(
      { error: (error as Error).message, quotaCooldown },
      'Live LLM stream failed; using deterministic offline answer',
    );
    usedFallback = true;
    activeProvider = provider.name;
    if (knowledge && factualQuestion) {
      content =
        knowledge.structured ??
        `**${knowledge.title}**\n${knowledge.extract}\n\nSource: [${knowledge.source === 'wikipedia' ? 'Wikipedia' : 'Curated reference'}](${knowledge.url})`;
      toolUsed = 'knowledge_lookup';
      activeProvider = knowledge.source === 'curated' ? 'curated-fact' : 'wikipedia-live';
    } else if (liveResults && liveResults.length > 0) {
      content = liveResults
        .slice(0, 2)
        .map((r) => `${r.snippet.slice(0, 340).trim()}${r.link ? ` ([source](${r.link}))` : ''}`)
        .join('\n\n');
      toolUsed = 'live_web_search';
      activeProvider = 'serper-live';
    } else if (asksCurrentData && !liveResults) {
      content =
        `I don't have a verified **live data feed** connected for "${prompt.slice(0, 120)}", so I won't guess current prices or breaking news.\n\n` +
        `To enable real-time web answers, set \`SEARCH_API_URL\` + \`SEARCH_API_KEY\` (Serper-compatible Google Search) or \`AI_API_KEY\` in \`.env\` and restart — TeamFlow will then ground current questions in live search results.\n\n` +
        `I can still answer historical, conceptual, project, document, and coding questions offline.`;
      toolUsed = 'live_data_unavailable';
      activeProvider = 'offline-honest';
    } else if (document) {
      const answer = answerDocument(document, prompt);
      content = answer.content;
      toolUsed = answer.toolUsed;
    } else if (intent === 'general') {
      // Free live encyclopedic knowledge (no API key, no quota) before offline engine.
      const fallbackKnowledge = knowledge ?? (await lookupKnowledge(prompt));
      if (fallbackKnowledge) {
        content =
          fallbackKnowledge.structured ??
          `**${fallbackKnowledge.title}**\n${fallbackKnowledge.extract}\n\nSource: [Reference](${fallbackKnowledge.url})`;
        toolUsed = 'knowledge_lookup';
        activeProvider = fallbackKnowledge.source === 'structured' ? 'curated-structured' : 'wikipedia-live';
      } else {
        const answer = answerGeneral(prompt, ctx);
        content = answer.content;
        toolUsed = answer.toolUsed;
      }
    } else {
      const answer = await answerProjectIntent(
        ctx,
        prompt,
        intent as Exclude<Intent, 'image' | 'generate_presentation' | 'generate_document' | 'document' | 'general'>,
      );
      content = answer.content;
      toolUsed = answer.toolUsed;
    }
    content = enforceLineLimit(content, prompt).trim();
    // Never persist an empty or source-only response (e.g. failed LLM with a bare citation).
    if (!content || /^Source:\s*\[/i.test(content) || content.length < 20) {
      const fallback = answerGeneral(prompt, ctx);
      content = enforceLineLimit(fallback.content, prompt).trim();
      toolUsed = fallback.toolUsed;
      activeProvider = 'offline-engine';
    }
    for (const word of content.split(/(\s+)/)) onChunk(word);
  }

  const metadata =
    image || generatedDocument
      ? ({ ...(image ? { image } : {}), ...(generatedDocument ? { generatedDocument } : {}) } as Prisma.InputJsonValue)
      : undefined;
  const assistant = await prisma.aiMessage.create({
    data: { conversationId: conversation.id, role: 'ASSISTANT', content, toolUsed, ...(metadata ? { metadata } : {}) },
  });
  logger.info({ provider: activeProvider, toolUsed, chars: content.length }, 'Copilot response completed');
  return {
    message: {
      id: assistant.id,
      role: 'ASSISTANT',
      content,
      toolUsed: assistant.toolUsed,
      image,
      generatedDocument,
      createdAt: assistant.createdAt.toISOString(),
    },
    toolUsed: assistant.toolUsed,
    provider: activeProvider,
    fallback: usedFallback,
  };
}

export function formatAppError(error: unknown): { status: number; code: string; message: string } {
  if (error instanceof AppError) return { status: error.statusCode, code: error.code, message: error.message };
  return { status: 500, code: 'AI_COPILOT_ERROR', message: 'AI assistant failed' };
}
