import type { AiBreakdown, AiSummary, AiTaskDescription, AiWorkloadSuggestion, TaskPriority } from '@teamflow/shared';
import { getEffectiveAiConfig } from './runtimeConfig';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIProvider {
  readonly name: string;
  complete(
    messages: ChatMessage[],
    options?: { maxTokens?: number; temperature?: number },
  ): Promise<string>;
}

const SYSTEM_PROMPT =
  'You are TeamFlow AI, an assistant for software project management. ' +
  'Respond ONLY with valid JSON matching the requested schema. ' +
  'Ground every claim in the provided project data. Never invent task titles or people. ' +
  'Keep all strings concise and professional.';

export function aiMessages(instruction: string, data: unknown): ChatMessage[] {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `${instruction}\n\nProject data (JSON):\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\``,
    },
  ];
}

class OpenAICompatibleProvider implements AIProvider {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly model: string,
  ) {}

  get name() {
    return this.model;
  }

  async complete(
    messages: ChatMessage[],
    options?: { maxTokens?: number; temperature?: number },
  ): Promise<string> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: options?.temperature ?? 0.2,
        max_tokens: options?.maxTokens ?? 900,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`AI provider HTTP ${res.status}`);
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new Error('Empty AI response');
    return content;
  }
}

/** Deterministic, data-grounded provider used when AI_API_KEY is unset (dev/tests/demos). */
class MockAIProvider implements AIProvider {
  readonly name = 'mock-deterministic';

  async complete(messages: ChatMessage[]): Promise<string> {
    const prompt = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const match = prompt.match(/```json\s*([\s\S]*?)```/);
    if (!match) throw new Error('Missing JSON data payload');
    const data = JSON.parse(match[1]) as Record<string, unknown>;

    if (data.intent === 'task-description') return JSON.stringify(fallbackTaskDescription(data));
    if ('openTasks' in data && 'members' in data) return JSON.stringify(fallbackWorkload(data));
    if ('title' in data && !('tasks' in data)) return JSON.stringify(fallbackBreakdown(data));
    return JSON.stringify(fallbackSummary(data));
  }
}

let provider: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (!provider) {
    const cfg = getEffectiveAiConfig();
    provider = cfg.aiApiKey
      ? new OpenAICompatibleProvider(cfg.aiApiKey, cfg.aiBaseUrl, cfg.aiModel)
      : new MockAIProvider();
  }
  return provider;
}

// ---------------------------------------------------------------------------
// Deterministic fallbacks (also power the mock provider)
// ---------------------------------------------------------------------------
interface TaskLite {
  id?: string;
  title: string;
  status: string;
  priority: string;
  storyPoints?: number | null;
  dueDate?: string | null;
  assignee?: string | null;
}

export function fallbackSummary(data: Record<string, unknown>): AiSummary {
  const tasks = (data.tasks as TaskLite[]) ?? [];
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'DONE');
  const open = tasks.filter((t) => t.status !== 'DONE');
  const now = Date.now();
  const overdue = open.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now);
  const urgent = open.filter((t) => t.priority === 'URGENT' || t.priority === 'HIGH');
  const rate = total === 0 ? 0 : Math.round((done.length / total) * 100);

  return {
    headline: `${done.length} of ${total} tasks complete (${rate}%)`,
    summary:
      `The project has ${total} tracked tasks with ${done.length} completed and ${open.length} still open. ` +
      `${urgent.length} open items are high or urgent priority; ${overdue.length} are past their due date.`,
    highlights: done.slice(0, 3).map((t) => `Completed: ${t.title}`),
    risks: [
      ...overdue.slice(0, 3).map((t) => `Overdue: ${t.title}`),
      ...(urgent.length > 3 ? [`${urgent.length} high-priority items remain open`] : []),
    ].slice(0, 4),
    nextSteps: urgent.slice(0, 3).map((t) => `Prioritize: ${t.title}`),
  };
}

export function fallbackBreakdown(data: Record<string, unknown>): AiBreakdown {
  const title = String(data.title ?? 'Task');
  return {
    description:
      `${title}: define acceptance criteria, implement the change with clean error handling, ` +
      `and add automated tests covering the happy path and failure cases.`,
    subtasks: [
      { title: `Spec & acceptance criteria for ${title}`, priority: 'MEDIUM', storyPoints: 2 },
      { title: `Implement ${title}`, priority: 'HIGH', storyPoints: 5 },
      { title: `Test & review ${title}`, priority: 'MEDIUM', storyPoints: 3 },
    ],
  };
}

interface OpenTaskLite extends TaskLite {
  id: string;
  assignee?: string | null;
}
interface MemberLite {
  id: string;
  name: string;
  role?: string;
}

export function fallbackWorkload(data: Record<string, unknown>): {
  suggestions: AiWorkloadSuggestion[];
  notes: string;
} {
  const openTasks = (data.openTasks as OpenTaskLite[]) ?? [];
  const members = (data.members as MemberLite[]) ?? [];
  const load = new Map<string, number>(members.map((m) => [m.id, 0]));
  for (const task of openTasks) {
    if (task.assignee && load.has(task.assignee)) {
      load.set(task.assignee, (load.get(task.assignee) ?? 0) + (task.storyPoints ?? 0));
    }
  }
  const sorted = [...load.entries()].sort((a, b) => b[1] - a[1]);
  const [heavyId, heavyPoints] = sorted[0] ?? ['', 0];
  // Prefer regular MEMBERs as reassignment targets before OWNER/ADMIN.
  const others = sorted.filter(([id]) => id !== heavyId);
  const memberCandidates = others.filter(
    ([id]) => members.find((m) => m.id === id)?.role === 'MEMBER',
  );
  const [lightId, lightPoints] = memberCandidates.at(-1) ?? others.at(-1) ?? ['', 0];

  const candidates = openTasks
    .filter((t) => t.assignee === heavyId)
    .sort((a, b) => (b.storyPoints ?? 0) - (a.storyPoints ?? 0));

  if (heavyId && lightId && heavyId !== lightId && heavyPoints - lightPoints > 5 && candidates[0]) {
    const task = candidates[0];
    return {
      suggestions: [
        {
          taskId: task.id,
          taskTitle: task.title,
          fromMember: members.find((m) => m.id === heavyId)?.name ?? null,
          toMember: members.find((m) => m.id === lightId)?.name ?? 'Unassigned',
          toMemberId: lightId,
          reason: `Balances open story points (${heavyPoints} → ${lightPoints}) and reduces delivery risk`,
          impactPoints: task.storyPoints ?? 0,
        },
      ],
      notes: `Reassigning "${task.title}" reduces the load gap from ${heavyPoints - lightPoints} to ${Math.max(0, heavyPoints - (task.storyPoints ?? 0) - (lightPoints + (task.storyPoints ?? 0)))} points.`,
    };
  }
  return {
    suggestions: [],
    notes: `Workload is reasonably balanced across ${members.length} members (max spread ${Math.max(0, heavyPoints - lightPoints)} points).`,
  };
}

interface Category {
  test: RegExp;
  focus: string;
  objective: string;
  criteria: string[];
  priority: TaskPriority;
  points: number;
  stepPrefix: string;
}

const CATEGORIES: Category[] = [
  {
    test: /ui|ux|design|screen|interface|layout|accessib|visual|style|theme/i,
    focus: 'visual consistency, responsive behavior, and WCAG AA accessibility',
    objective: 'Review and polish the interface for visual consistency, responsive layout, and accessibility against the design spec',
    criteria: [
      'Matches approved design tokens, spacing, and typography',
      'Renders correctly on small, tablet, and desktop viewports',
      'Keyboard navigation and screen-reader labels are verified',
    ],
    priority: 'MEDIUM',
    points: 5,
    stepPrefix: 'Audit visual & accessibility',
  },
  {
    test: /api|endpoint|backend|server|database|db|migration|query|schema/i,
    focus: 'API contract validation, error handling, and indexed query performance',
    objective: 'Harden the API endpoints with schema validation, structured error responses, and performant indexed queries',
    criteria: [
      'Request and response payloads validated with Zod schemas',
      'Proper 4xx/5xx status codes and structured error responses',
      'Queries verified with EXPLAIN ANALYZE and integration tests',
    ],
    priority: 'HIGH',
    points: 8,
    stepPrefix: 'Design contract & indexes',
  },
  {
    test: /bug|fix|issue|crash|error|regression|broken|defect/i,
    focus: 'root-cause analysis, minimal safe fix, and regression prevention',
    objective: 'Reproduce the root cause, apply a minimal safe fix, and add a regression test so the issue cannot recur',
    criteria: [
      'Root cause identified and reproduced with a failing test',
      'Fix addresses the cause without introducing side effects',
      'Regression test added and full suite passes',
    ],
    priority: 'HIGH',
    points: 3,
    stepPrefix: 'Reproduce & isolate',
  },
  {
    test: /auth|login|jwt|token|security|permission|rbac|session/i,
    focus: 'secure session handling, authorization checks, and abuse prevention',
    objective: 'Implement secure authentication with hashed passwords, rotating tokens, server-side authorization, and negative security tests',
    criteria: [
      'Credentials hashed and tokens rotated with reuse detection',
      'Role/tenant checks enforced server-side on every route',
      'Negative security tests cover unauthorized and cross-tenant access',
    ],
    priority: 'URGENT',
    points: 8,
    stepPrefix: 'Review threat model',
  },
  {
    test: /test|qa|spec|coverage|e2e|unit|integration/i,
    focus: 'test reliability, meaningful assertions, and coverage of failure cases',
    objective: 'Add deterministic automated tests covering happy paths, failure cases, and CI coverage reporting',
    criteria: [
      'Happy path and edge/failure cases are covered',
      'Tests are deterministic and independent of external state',
      'Coverage report generated in CI with no flaky suites',
    ],
    priority: 'MEDIUM',
    points: 5,
    stepPrefix: 'Define test matrix',
  },
  {
    test: /performance|optimi|cache|speed|latency|scale|load/i,
    focus: 'measurable latency reduction and bottleneck elimination',
    objective: 'Profile the hottest paths, remove bottlenecks, and verify the improvement with a reproducible load test',
    criteria: [
      'Baseline p50/p95 latency measured before changes',
      'Improvement verified with a reproducible load test',
      'No regressions in correctness or cache invalidation',
    ],
    priority: 'HIGH',
    points: 5,
    stepPrefix: 'Profile & benchmark',
  },
  {
    test: /doc|readme|release|note|guide|onboard/i,
    focus: 'clarity, accuracy, and usefulness for new readers',
    objective: 'Write clear, verified documentation with runnable examples so new team members can get started quickly',
    criteria: [
      'Steps verified from a clean environment',
      'Screenshots or examples included where helpful',
      'Links, commands, and version numbers checked',
    ],
    priority: 'LOW',
    points: 2,
    stepPrefix: 'Outline & draft',
  },
  {
    test: /mobile|offline|sync|push|notification|chat|real-?time|socket/i,
    focus: 'reliable state synchronization, reconnection, and conflict handling',
    objective: 'Ensure updates sync live across clients with clean reconnection, conflict resolution, and graceful rollback',
    criteria: [
      'Updates propagate to all clients without polling',
      'Disconnects and reconnects reconcile authoritative state',
      'Optimistic updates roll back cleanly on conflicts',
    ],
    priority: 'HIGH',
    points: 8,
    stepPrefix: 'Model sync protocol',
  },
];

/** Produces a distinct, title-grounded description per task (used by the mock + fallback). */
export function fallbackTaskDescription(data: Record<string, unknown>): AiTaskDescription {
  const title = String(data.title ?? 'Task').trim();
  const context = String(data.context ?? '').trim();
  const category = CATEGORIES.find((c) => c.test.test(title)) ?? {
    test: /.*/,
    focus: 'clear scope, clean implementation, and verifiable completion',
    objective: 'Clarify the requirements, implement the change cleanly, and verify completion with tests',
    criteria: [
      'Requirements and acceptance criteria are confirmed',
      'Implementation follows existing project conventions',
      'Changes are reviewed and covered by tests',
    ],
    priority: 'MEDIUM' as TaskPriority,
    points: 5,
    stepPrefix: 'Clarify requirements',
  };

  const description =
    `${category.objective}. ` +
    `Scope: ${title}. ` +
    `Break the work into verifiable increments and document any assumptions or tradeoffs for reviewers.` +
    (context && context.length < 300 ? ` Additional context: ${context}` : '');

  return {
    description,
    acceptanceCriteria: category.criteria,
    suggestedPriority: category.priority,
    estimatedPoints: category.points,
    subtasks: [
      { title: `${category.stepPrefix} for "${title}"`, priority: 'MEDIUM', storyPoints: 2 },
      { title: `Implement ${title}`, priority: category.priority, storyPoints: Math.max(2, category.points - 2) },
      { title: `Verify & review ${title}`, priority: 'MEDIUM', storyPoints: 2 },
    ],
  };
}
