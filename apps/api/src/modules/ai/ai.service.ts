import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  aiApplySuggestionSchema,
  aiBreakdownRequestSchema,
  aiShareSchema,
  aiTaskDescriptionRequestSchema,
  TaskPrioritySchema,
  type AiBreakdown,
  type AiBreakdownRequest,
  type AiMeta,
  type AiSummary,
  type AiTaskDescription,
  type AiWorkloadSuggestion,
} from '@teamflow/shared';
import type { Project } from '@prisma/client';
import { logger } from '../../config/logger';
import { prisma } from '../../db/prisma';
import { AppError } from '../../middleware/error';
import { emitToProject } from '../../realtime/events';
import { cached, invalidateCache } from '../../utils/cache';
import { toTaskDto } from '../../utils/serializers';
import { createProjectMessage, type MessageDto } from '../chat/chat.service';
import { notify } from '../notifications/notification.service';
import {
  aiMessages,
  fallbackBreakdown,
  fallbackSummary,
  fallbackTaskDescription,
  fallbackWorkload,
  getAIProvider,
  type ChatMessage,
} from './provider';
import { checkAiRateLimit } from './rateLimit';

const summarySchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  highlights: z.array(z.string()),
  risks: z.array(z.string()),
  nextSteps: z.array(z.string()),
});

const breakdownSchema = z.object({
  description: z.string().min(1),
  subtasks: z
    .array(
      z.object({
        title: z.string().min(1),
        priority: TaskPrioritySchema,
        storyPoints: z.number().int().min(0).max(100),
      }),
    )
    .max(8),
});

const workloadSchema = z.object({
  suggestions: z
    .array(
      z.object({
        taskId: z.string(),
        taskTitle: z.string(),
        fromMember: z.string().nullable(),
        toMember: z.string(),
        toMemberId: z.string(),
        reason: z.string(),
        impactPoints: z.number(),
      }),
    )
    .max(10),
  notes: z.string(),
});

const taskDescriptionSchema = z.object({
  description: z.string().min(1),
  acceptanceCriteria: z.array(z.string()).min(1).max(8),
  suggestedPriority: TaskPrioritySchema,
  estimatedPoints: z.number().int().min(0).max(100),
  subtasks: z
    .array(
      z.object({
        title: z.string().min(1),
        priority: TaskPrioritySchema,
        storyPoints: z.number().int().min(0).max(100),
      }),
    )
    .max(8),
});

function extractJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return JSON.parse(cleaned);
}

function hash(data: unknown): string {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

async function runStructured<T>(
  schema: z.ZodType<T>,
  messages: ChatMessage[],
  fallback: () => T,
): Promise<{ data: T; meta: Omit<AiMeta, 'cached'> }> {
  const start = Date.now();
  const provider = getAIProvider();
  try {
    const raw = await provider.complete(messages);
    const parsed = schema.safeParse(extractJson(raw));
    if (!parsed.success) throw new Error(`Invalid AI JSON: ${parsed.error.message}`);
    logger.info(
      {
        provider: provider.name,
        durationMs: Date.now() - start,
        inputChars: messages[1].content.length,
        outputChars: raw.length,
      },
      'AI structured output validated',
    );
    return {
      data: parsed.data,
      meta: { provider: provider.name, fallback: false, durationMs: Date.now() - start },
    };
  } catch (error) {
    logger.warn(
      { provider: provider.name, error: (error as Error).message },
      'AI provider failed; returning deterministic fallback',
    );
    return {
      data: fallback(),
      meta: { provider: `${provider.name}+fallback`, fallback: true, durationMs: Date.now() - start },
    };
  }
}

async function collectSummaryData(project: Project) {
  const [tasks, activities, memberCount] = await Promise.all([
    prisma.task.findMany({
      where: { projectId: project.id },
      include: { assignee: { select: { name: true } } },
      orderBy: { number: 'asc' },
      take: 200,
    }),
    prisma.activityLog.findMany({
      where: { projectId: project.id },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
    prisma.membership.count({ where: { workspaceId: project.workspaceId } }),
  ]);
  return {
    project: { name: project.name, key: project.key },
    teamMembers: memberCount,
    tasks: tasks.map((t) => ({
      title: t.title,
      status: t.status,
      priority: t.priority,
      storyPoints: t.storyPoints,
      dueDate: t.dueDate?.toISOString() ?? null,
      assignee: t.assignee?.name ?? null,
    })),
    recentActivity: activities.map((a) => ({
      action: a.action,
      actor: a.actor.name,
      at: a.createdAt.toISOString(),
    })),
  };
}

export async function generateSummary(
  project: Project,
  userId: string,
): Promise<{ data: AiSummary; meta: AiMeta }> {
  checkAiRateLimit(userId);
  const data = await collectSummaryData(project);
  const instruction =
    'Write a concise project status summary as JSON with keys: headline, summary, highlights (array of strings), ' +
    'risks (array of strings), nextSteps (array of strings). Reference only real tasks from the data.';
  const { value, hit } = await cached(`ai:summary:${project.id}:${hash(data)}`, 300_000, () =>
    runStructured<AiSummary>(
      summarySchema,
      aiMessages(instruction, data),
      () => fallbackSummary(data as unknown as Record<string, unknown>),
    ),
  );
  return { data: value.data, meta: { ...value.meta, cached: hit } };
}

export async function generateBreakdown(
  project: Project,
  userId: string,
  input: AiBreakdownRequest,
): Promise<{ data: AiBreakdown; meta: AiMeta }> {
  checkAiRateLimit(userId);
  const parsedInput = aiBreakdownRequestSchema.parse(input);
  const data = {
    project: { name: project.name, key: project.key },
    title: parsedInput.title,
    description: parsedInput.description ?? '',
  };
  const instruction =
    'Expand this task into a clear description and 2-4 actionable subtasks. Respond as JSON with keys: ' +
    'description (string), subtasks (array of { title, priority, storyPoints } where priority is LOW|MEDIUM|HIGH|URGENT).';
  const { value, hit } = await cached(`ai:breakdown:${project.id}:${hash(data)}`, 300_000, () =>
    runStructured<AiBreakdown>(
      breakdownSchema,
      aiMessages(instruction, data),
      () => fallbackBreakdown(data as unknown as Record<string, unknown>),
    ),
  );
  return { data: value.data, meta: { ...value.meta, cached: hit } };
}

export async function optimizeWorkload(
  project: Project,
  userId: string,
): Promise<{ data: { suggestions: AiWorkloadSuggestion[]; notes: string }; meta: AiMeta }> {
  checkAiRateLimit(userId);
  const [openTasks, memberships] = await Promise.all([
    prisma.task.findMany({
      where: { projectId: project.id, status: { not: 'DONE' } },
      include: { assignee: { select: { id: true, name: true } } },
      orderBy: { number: 'asc' },
      take: 200,
    }),
    prisma.membership.findMany({
      where: { workspaceId: project.workspaceId },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  const data = {
    project: { name: project.name },
    members: memberships.map((m) => ({ id: m.user.id, name: m.user.name, role: m.role })),
    openTasks: openTasks.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      storyPoints: t.storyPoints ?? 0,
      dueDate: t.dueDate?.toISOString() ?? null,
      assignee: t.assignee?.id ?? null,
    })),
  };
  const instruction =
    'Analyze member workload (open story points, >20 is overloaded) and suggest reassignments from overloaded ' +
    'to underloaded members. Respond as JSON with keys: suggestions (array of { taskId, taskTitle, fromMember, ' +
    'toMember, toMemberId, reason, impactPoints }) and notes (string). Only use real task IDs and member IDs.';
  const { value, hit } = await cached(`ai:workload:${project.id}:${hash(data)}`, 60_000, () =>
    runStructured<{ suggestions: AiWorkloadSuggestion[]; notes: string }>(
      workloadSchema,
      aiMessages(instruction, data),
      () => fallbackWorkload(data as unknown as Record<string, unknown>),
    ),
  );
  return { data: value.data, meta: { ...value.meta, cached: hit } };
}

export async function applyWorkloadSuggestion(
  project: Project,
  actor: { id: string; name: string },
  body: unknown,
) {
  const { taskId, assigneeId } = aiApplySuggestionSchema.parse(body);
  const task = await prisma.task.findFirst({ where: { id: taskId, projectId: project.id } });
  if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

  const isMember = await prisma.membership.findUnique({
    where: { workspaceId_userId: { workspaceId: project.workspaceId, userId: assigneeId } },
  });
  if (!isMember) throw new AppError(400, 'INVALID_ASSIGNEE', 'Assignee must be a workspace member');

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: { assigneeId, version: { increment: 1 } },
    include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
  });
  invalidateCache(`analytics:${project.id}`);
  emitToProject(project.id, 'task:updated', { task: toTaskDto(updated), actorId: actor.id });
  if (assigneeId !== actor.id) {
    await notify({
      userId: assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'Task reassigned by TeamFlow AI',
      body: `${project.key}-${updated.number}: ${updated.title}`,
      link: `/projects/${project.id}/board?task=${taskId}`,
    });
  }
  return toTaskDto(updated);
}

/** Generates a description tailored to the specific task title (not a shared template). */
export async function generateTaskDescription(
  project: Project,
  userId: string,
  input: unknown,
): Promise<{ data: AiTaskDescription; meta: AiMeta }> {
  checkAiRateLimit(userId);
  const parsed = aiTaskDescriptionRequestSchema.parse(input);
  const data = {
    intent: 'task-description',
    project: { name: project.name, key: project.key },
    title: parsed.title,
    context: parsed.context ?? '',
  };
  const instruction =
    'Write a detailed, task-specific description for THIS exact task title (do not reuse generic boilerplate). ' +
    'Respond as JSON with keys: description (string), acceptanceCriteria (array of strings), ' +
    'suggestedPriority (LOW|MEDIUM|HIGH|URGENT), estimatedPoints (number), ' +
    'subtasks (array of { title, priority, storyPoints }). Tailor scope to the domain implied by the title.';
  const { value, hit } = await cached(
    `ai:task-description:${project.id}:${hash(data)}`,
    300_000,
    () =>
      runStructured<AiTaskDescription>(
        taskDescriptionSchema,
        aiMessages(instruction, data),
        () => fallbackTaskDescription(data as unknown as Record<string, unknown>),
      ),
  );
  return { data: value.data, meta: { ...value.meta, cached: hit } };
}

/** Shares an AI summary/brief to the project chat so every teammate receives it live. */
export async function shareToTeamChat(
  project: Project,
  author: { id: string; name: string },
  body: unknown,
): Promise<MessageDto> {
  const { text } = aiShareSchema.parse(body);
  const message = await createProjectMessage(project, author.id, `📋 ${text}`);
  emitToProject(project.id, 'chat:message', message);
  return message;
}
