# TeamFlow AI — Design & Evaluation

## 0. Real-Time AI Copilot (ChatGPT / Gemini / Perplexity-style)

The copilot answers **any question based on the question itself** — general knowledge, coding concepts, people, project data, uploaded documents, and image generation — with token-by-token streaming over the authenticated Socket.IO connection.

| Capability | How it works |
|---|---|
| **General Q&A** | With `AI_API_KEY`: full LLM streaming (SSE) with optional project/document context injected only when relevant. Without a key: offline general assistant with an engineering/resume knowledge base, greetings, identity, calculations, and honest disclosure of offline limits. |
| **Image generation** | `POST /projects/:id/ai/image` or any prompt like *"generate an image of a sunset"*. Uses OpenAI Images API when configured; otherwise a deterministic **procedural SVG artwork generator** interpreting prompt keywords (sunset, ocean, space, city, forest, style) — saved as a real image with a signed preview URL. |
| **Document explanation** | Upload PDF/TXT/MD/CSV/JSON/HTML/images with the **+** button (`POST /projects/:id/ai/documents`). Text is extracted (`pdf-parse` for PDFs), stored in `AiDocument`, and included in `ai:ask` via `documentId` for grounded summaries & keyword-based Q&A. |
| **Project intelligence & tools** | Live DB context for summaries, workload, task descriptions, `create_task`, `apply_workload_suggestion`, `send_to_chat`. |
| **Safety** | Role checks, 12 req/min rate limit, `AbortController` cancellation, signed image URLs (10m), stored conversation metadata, Zod validation. |

### Socket events

The primary interface is a **conversational copilot** (`AIAssistantModal.tsx`) delivering token-by-token streaming over the authenticated Socket.IO connection — the same pattern used by production AI assistants:

| Socket event | Direction | Purpose |
|---|---|---|
| `ai:ask` | client → server | `{ projectId, prompt }` with ack; checks role, rating limit, loads live DB context |
| `ai:start` / `ai:thinking` | server → client | marks generation start & reasoning state |
| `ai:chunk` | server → client | streams individual text deltas (SSE from real LLM, or word-by-word from deterministic provider) |
| `ai:done` | server → client | final persisted message + `toolUsed` + provider meta |
| `ai:error` | server → client | structured error (rate limit / permission / provider) |
| `ai:stop` | client → server | aborts an in-flight stream via `AbortController` |

**Live context & tool execution:** every prompt reads current tasks, statuses, due dates, members, and workload from PostgreSQL. Intent routing executes real tools:
- `create_task` — creates a task with an AI-generated title-specific description, emits `task:created` live, logs activity, invalidates analytics cache
- `apply_workload_suggestion` — reassigns an overloaded task, emits `task:updated`, notifies the assignee
- `send_to_chat` — posts the grounded summary to project chat for everyone online
- `project_summary`, `analyze_workload`, `task_description`, `query_tasks` — grounded answers with no invented data

**Persistence:** `AiConversation` (unique per project+user) and `AiMessage` (role, content, `toolUsed`) survive reloads; REST `GET/DELETE /projects/:id/ai/conversation` manages history. Rate limiting (12 req/min), role checks (Viewers cannot execute mutating tools), AbortController cancellation, and deterministic fallback all apply.

## 1. Four-tier provider strategy (works with zero API key)

1. **Configured LLM (`AI_API_KEY`):** any OpenAI-compatible endpoint (`AI_BASE_URL`, `AI_MODEL`) — OpenAI, OpenRouter, Groq, Gemini-compatible, or local Ollama. Unlimited streaming for chat, documents, and task descriptions; OpenAI Images API (`AI_IMAGE_MODEL`) for images.
2. **Grounded live knowledge (Perplexity-style):** factual questions (`who/what/define/father of…`) are answered from Wikipedia REST API + curated reference facts (`knowledge.service.ts`) — free, no key, no quota, with source links. Retrieved facts are also injected into LLM prompts for enrichment.
3. **Free no-key AI tier:** streams from an OpenAI-compatible free endpoint (`AI_FREE_BASE_URL`, `AI_FREE_MODEL`) and generates real diffusion images/thumbnails (`AI_IMAGE_FREE_URL`). Detects free-tier HTTP 402/429 cooldowns and falls back instantly instead of failing.
4. **Offline deterministic engine:** broad engineering/general knowledge base, project intelligence tools, section-aware document Q&A (`pdf-parse` v2 `PDFParse` class), procedural SVG image fallback, and a zero-dependency PDF 1.4 writer (`renderPdf`) for generated documents.

**Document & presentation generation:** prompts like *"Generate a PDF about JWT security best practices"* or *"generate a 4 slides PPT for software engineering"* produce a real multi-page PDF (zero-dependency PDF 1.4 writer, honors requested page count), Markdown/TXT, or a valid multi-slide **.pptx** (pure-JS OOXML/ZIP writer, LLM-planned slides with Past/Present/Applications/Advantages/Disadvantages/Future Scope and **embedded AI images per slide** when requested) persisted in `AiGeneratedDocument` and served through a 10-minute signed URL with a Download button in chat.

**Real-time data honesty & live search:** questions about *current* prices, news, or "today" never fall back to outdated Wikipedia articles. When `SEARCH_API_URL` + `SEARCH_API_KEY` (Serper-compatible Google Search) are configured, live results are injected into the LLM prompt with citations; otherwise the assistant clearly states that no verified live feed is connected instead of guessing.

**Runtime API connection (in-app Settings):** the **key icon** in the AI Copilot header opens a Settings modal (`GET/POST/DELETE /api/v1/ai/settings`) where workspace owners/admins can paste an `AI_API_KEY` (with one-click presets for Google Gemini OpenAI-compatible endpoint, OpenAI, OpenRouter, Groq) and a Serper-compatible `SEARCH_API_KEY` **without restarting or editing `.env`**. Keys are stored in a gitignored local dev file (`apps/api/.ai-runtime.json`, mode 0600) so they survive hot-reloads, are redacted from logs, and never returned to clients. Production should use environment variables / secret manager.

**Polish guardrails:** generated PDFs/Markdown/PPTX never include the raw user prompt; task descriptions never append `Suggested:` priority/points lines; offline image fallback renders subject-specific vector art (car, computer, phone, AI network, animal, flower, house) rather than generic scenery.

**Accuracy guardrails:** curated structured knowledge (Definition, How it works, Applications, Advantages, Disadvantages, Uses, Beginner example) for high-frequency topics; Wikipedia strict title-relevance checks (blocks "Monty Python" for "Python programming" or film titles for person names); conversation-history relevance filtering so unrelated prior answers never pollute new replies; explicit line-count adherence (`"for 5 lines"` → exactly 5 lines); and image-prompt engineering with 16:9 thumbnails + retry before SVG fallback.

The UI shows the active provider badge (`wikipedia-live`, `free-llm`, model name, or `mock-deterministic`) on every response. Tests force tier 4 via `tests/setup.ts` so CI is deterministic and offline.

## 2. Features

| Endpoint | Input | Structured JSON output | Guardrails |
|---|---|---|---|
| `POST /projects/:id/ai/summary` | Real tasks, recent activity, team size | `headline`, `summary`, `highlights`, `risks`, `nextSteps` | 5-min prompt-hash cache, Zod schema, rate limit |
| `POST /projects/:id/ai/breakdown` | Task title + context | `description`, `subtasks[]` (title, priority, points) | 5-min cache, enum/points validation, MEMBER+ |
| `POST /projects/:id/ai/workload` | Open tasks + member roles | `suggestions[]` (real task/member IDs), `notes` | 1-min cache, ID validation, prefers MEMBER over OWNER/ADMIN as target |
| `POST /projects/:id/ai/task-description` | `title`, optional `context` | `description`, `acceptanceCriteria[]`, `suggestedPriority`, `estimatedPoints`, `subtasks[]` — **unique per task title** via domain classification (UI/UX, API, auth, bug, tests, performance, docs, mobile/real-time) | 5-min prompt-hash cache, Zod schema, rate limit, MEMBER+ |
| `POST /projects/:id/ai/share` | `text` | Persisted & broadcast `MessageDto` | Posts an AI summary or task brief to project chat so every teammate receives it live |
| `POST /projects/:id/ai/workload/apply` | `taskId`, `assigneeId` | Updated `TaskDto` | Membership check, version bump, notification, cache invalidation |

## 3. Guardrails & production practices

- **Grounding:** only project-scoped task/activity data is sent to the model; prompts explicitly forbid inventing tasks or people.
- **Schema validation:** every model response is parsed and validated with Zod before reaching the client; invalid JSON triggers a deterministic fallback (never a 500).
- **Cost & abuse control:** per-user sliding-window rate limit (12 requests/minute), prompt-hash caching, max token cap, and structured logging of provider, latency, and character counts (no PII in logs).
- **Fail gracefully:** provider timeouts/errors fall back to local heuristics; responses report `meta.fallback`, `meta.cached`, `meta.provider`, and `meta.durationMs`.

## 4. Eval harness

`apps/api/tests/ai.test.ts` acts as a regression/eval suite over golden cases:

1. Summary is schema-valid, grounded in real task titles, and hits cache on repeat.
2. Breakdown produces 2–8 subtasks with valid priorities and story points.
3. Workload produces a real reassignment with valid `toMemberId`, and applying it updates the DB plus notifies the assignee.
4. Rate limiting and RBAC (Viewer cannot generate breakdowns/apply; outsider denied).

Run: `npm run test -w @teamflow/api -- tests/ai.test.ts`

## 5. Enabling a real model

```powershell
# .env (root)
AI_API_KEY="sk-..."
AI_BASE_URL="https://api.openai.com/v1"
AI_MODEL="gpt-4o-mini"
```
Restart `npm run dev`. No code changes required.
