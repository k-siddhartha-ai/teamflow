import { Router } from 'express';
import { z } from 'zod';
import {
  createProjectSchema,
  createTaskSchema,
  hasRole,
  moveTaskSchema,
  TaskStatusSchema,
  updateTaskSchema,
  type ProjectDto,
} from '@teamflow/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import {
  requireProjectAccess,
  resolveProjectRole,
  resolveWorkspaceRole,
} from '../middleware/rbac';
import { getAnalytics } from '../modules/analytics/analytics.service';
import { listProjectMessages } from '../modules/chat/chat.service';
import { notify } from '../modules/notifications/notification.service';
import { emitToProject } from '../realtime/events';
import { logActivity } from '../utils/activity';
import { invalidateCache } from '../utils/cache';
import { keyBetween } from '../utils/fractionalIndex';
import { toTaskDto } from '../utils/serializers';

export const projectsRouter = Router();
projectsRouter.use(authenticate);

const createProjectBodySchema = createProjectSchema.extend({
  workspaceId: z.string().cuid(),
});

projectsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const memberships = await prisma.membership.findMany({
      where: { userId: req.user!.id },
      select: { workspaceId: true, role: true },
    });
    const workspaceRoles = new Map(memberships.map((m) => [m.workspaceId, m.role]));
    const workspaceId = req.query.workspaceId;

    if (typeof workspaceId === 'string') {
      if (!workspaceRoles.has(workspaceId)) {
        throw new AppError(403, 'FORBIDDEN', 'You are not a member of this workspace');
      }
    }

    const projects = await prisma.project.findMany({
      where: {
        workspaceId:
          typeof workspaceId === 'string' ? workspaceId : { in: [...workspaceRoles.keys()] },
      },
      include: { _count: { select: { tasks: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const overrides = await prisma.projectMember.findMany({
      where: { userId: req.user!.id, projectId: { in: projects.map((p) => p.id) } },
      select: { projectId: true, role: true },
    });
    const overrideMap = new Map(overrides.map((o) => [o.projectId, o.role]));
    const doneGroups = await prisma.task.groupBy({
      by: ['projectId'],
      where: { projectId: { in: projects.map((p) => p.id) }, status: 'DONE' },
      _count: { _all: true },
    });
    const doneMap = new Map(doneGroups.map((g) => [g.projectId, g._count._all]));

    const data: ProjectDto[] = projects.map((project) => ({
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      key: project.key,
      description: project.description,
      role: overrideMap.get(project.id) ?? workspaceRoles.get(project.workspaceId)!,
      taskCount: project._count.tasks,
      doneCount: doneMap.get(project.id) ?? 0,
    }));
    res.json({ data });
  }),
);

projectsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { workspaceId, ...input } = createProjectBodySchema.parse(req.body);
    const role = await resolveWorkspaceRole(req.user!.id, workspaceId);
    if (!role || !hasRole(role, 'ADMIN')) {
      throw new AppError(403, 'FORBIDDEN', 'Only workspace admins can create projects');
    }

    const existing = await prisma.project.findUnique({
      where: { workspaceId_key: { workspaceId, key: input.key } },
    });
    if (existing) throw new AppError(409, 'KEY_TAKEN', 'A project with this key already exists');

    const project = await prisma.project.create({
      data: {
        ...input,
        slug: `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || input.key.toLowerCase()}-${Date.now().toString(36).slice(-4)}`,
        workspaceId,
        createdById: req.user!.id,
      },
    });
    await logActivity({
      workspaceId,
      projectId: project.id,
      actorId: req.user!.id,
      action: 'CREATED',
      metadata: { entity: 'project', name: project.name },
    });

    res.status(201).json({
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      key: project.key,
      description: project.description,
      role,
      taskCount: 0,
      doneCount: 0,
    } satisfies ProjectDto);
  }),
);

projectsRouter.get(
  '/:projectId',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const project = req.project!;
    const grouped = await prisma.task.groupBy({
      by: ['status'],
      where: { projectId: project.id },
      _count: { _all: true },
    });
    res.json({
      project: {
        id: project.id,
        workspaceId: project.workspaceId,
        name: project.name,
        key: project.key,
        description: project.description,
        role: req.workspaceRole,
      },
      counts: grouped.reduce<Record<string, number>>((acc, g) => {
        acc[g.status] = g._count._all;
        return acc;
      }, {}),
    });
  }),
);

projectsRouter.get(
  '/:projectId/tasks',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const status = req.query.status;
    const parsedStatus = typeof status === 'string' ? TaskStatusSchema.safeParse(status) : null;
    if (status !== undefined && (!parsedStatus || !parsedStatus.success)) {
      throw new AppError(400, 'INVALID_STATUS', 'Invalid task status');
    }

    const tasks = await prisma.task.findMany({
      where: {
        projectId: req.project!.id,
        ...(parsedStatus?.success ? { status: parsedStatus.data } : {}),
      },
      include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
      orderBy: [{ status: 'asc' }, { position: 'asc' }],
    });
    res.json({ data: tasks.map(toTaskDto) });
  }),
);

projectsRouter.post(
  '/:projectId/tasks',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = createTaskSchema.parse(req.body);
    const project = req.project!;

    if (input.assigneeId) {
      const assigneeRole = await resolveProjectRole(input.assigneeId, project);
      if (!assigneeRole) {
        throw new AppError(400, 'INVALID_ASSIGNEE', 'Assignee must be a member of the project');
      }
    }

    const task = await prisma.$transaction(async (tx) => {
      const last = await tx.task.findFirst({
        where: { projectId: project.id, status: input.status },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      const maxNumber = await tx.task.aggregate({
        where: { projectId: project.id },
        _max: { number: true },
      });
      const created = await tx.task.create({
        data: {
          projectId: project.id,
          number: (maxNumber._max.number ?? 0) + 1,
          title: input.title,
          description: input.description,
          status: input.status,
          priority: input.priority,
          position: keyBetween(last?.position ?? null, null),
          assigneeId: input.assigneeId ?? null,
          reporterId: req.user!.id,
          storyPoints: input.storyPoints ?? null,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          parentTaskId: input.parentTaskId ?? null,
        },
        include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
      });
      return created;
    });

    await logActivity({
      workspaceId: project.workspaceId,
      projectId: project.id,
      taskId: task.id,
      actorId: req.user!.id,
      action: 'CREATED',
      metadata: { title: task.title, key: `${project.key}-${task.number}` },
    });
    invalidateCache(`analytics:${project.id}`);
    emitToProject(project.id, 'task:created', { task: toTaskDto(task), actorId: req.user!.id });
    if (task.assigneeId && task.assigneeId !== req.user!.id) {
      await notify({
        userId: task.assigneeId,
        type: 'TASK_ASSIGNED',
        title: 'New task assigned to you',
        body: `${project.key}-${task.number}: ${task.title}`,
        link: `/projects/${project.id}/board?task=${task.id}`,
        metadata: { taskId: task.id, projectId: project.id },
      });
    }

    res.status(201).json(toTaskDto(task));
  }),
);

projectsRouter.patch(
  '/:projectId/tasks/:taskId',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = updateTaskSchema.parse(req.body);
    const { projectId, taskId } = req.params;
    const existing = await prisma.task.findFirst({ where: { id: taskId, projectId } });
    if (!existing) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

    const { version, ...fields } = input;
    const data: Prisma.TaskUpdateManyMutationInput = {
      ...fields,
      dueDate: fields.dueDate === undefined ? undefined : fields.dueDate ? new Date(fields.dueDate) : null,
      version: { increment: 1 },
    };

    const result = await prisma.task.updateMany({
      where: { id: taskId, projectId, version },
      data,
    });
    if (result.count === 0) {
      throw new AppError(409, 'TASK_CONFLICT', 'This task was changed by someone else. Refresh and try again.');
    }

    const updated = await prisma.task.findUniqueOrThrow({
      where: { id: taskId },
      include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
    });
    await logActivity({
      workspaceId: req.project!.workspaceId,
      projectId,
      taskId,
      actorId: req.user!.id,
      action: fields.assigneeId !== undefined ? 'ASSIGNED' : 'UPDATED',
      metadata: { title: updated.title, changed: Object.keys(fields) },
    });
    invalidateCache(`analytics:${projectId}`);
    emitToProject(projectId, 'task:updated', { task: toTaskDto(updated), actorId: req.user!.id });
    if (
      fields.assigneeId &&
      fields.assigneeId !== req.user!.id &&
      fields.assigneeId !== existing.assigneeId
    ) {
      await notify({
        userId: fields.assigneeId,
        type: 'TASK_ASSIGNED',
        title: 'You were assigned a task',
        body: `${req.project!.key}-${updated.number}: ${updated.title}`,
        link: `/projects/${projectId}/board?task=${taskId}`,
        metadata: { taskId, projectId },
      });
    }
    res.json(toTaskDto(updated));
  }),
);

projectsRouter.post(
  '/:projectId/tasks/:taskId/move',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = moveTaskSchema.parse(req.body);
    const { projectId, taskId } = req.params;

    const updated = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.task.findFirst({ where: { id: taskId, projectId } });
        if (!existing) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

        const column = await tx.task.findMany({
          where: { projectId, status: input.status, id: { not: taskId } },
          orderBy: { position: 'asc' },
          select: { id: true, position: true },
        });

        let beforePos: string | null = null;
        let afterPos: string | null = null;
        const hasBefore = input.beforeTaskId != null;
        const hasAfter = input.afterTaskId != null;

        if (hasBefore || hasAfter) {
          beforePos = hasBefore
            ? column.find((t) => t.id === input.beforeTaskId)?.position ?? null
            : null;
          afterPos = hasAfter
            ? column.find((t) => t.id === input.afterTaskId)?.position ?? null
            : null;
          if ((hasBefore && beforePos === null) || (hasAfter && afterPos === null)) {
            throw new AppError(409, 'BOARD_CHANGED', 'The board changed while you were dragging. Try again.');
          }
        } else {
          beforePos = column.at(-1)?.position ?? null;
        }

        const position = keyBetween(beforePos, afterPos);
        const result = await tx.task.updateMany({
          where: { id: taskId, projectId, version: input.version },
          data: { status: input.status, position, version: { increment: 1 } },
        });
        if (result.count === 0) {
          throw new AppError(409, 'TASK_CONFLICT', 'This task was changed by someone else. Refresh and try again.');
        }

        const task = await tx.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
        });
        return { task, from: existing.status };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await logActivity({
      workspaceId: req.project!.workspaceId,
      projectId,
      taskId,
      actorId: req.user!.id,
      action: 'MOVED',
      metadata: { title: updated.task.title, from: updated.from, to: input.status },
    });
    invalidateCache(`analytics:${projectId}`);
    emitToProject(projectId, 'task:moved', { task: toTaskDto(updated.task), actorId: req.user!.id });
    res.json(toTaskDto(updated.task));
  }),
);

projectsRouter.delete(
  '/:projectId/tasks/:taskId',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const { projectId, taskId } = req.params;
    const existing = await prisma.task.findFirst({ where: { id: taskId, projectId } });
    if (!existing) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

    await prisma.task.delete({ where: { id: taskId } });
    await logActivity({
      workspaceId: req.project!.workspaceId,
      projectId,
      actorId: req.user!.id,
      action: 'DELETED',
      metadata: { title: existing.title },
    });
    invalidateCache(`analytics:${projectId}`);
    emitToProject(projectId, 'task:deleted', { taskId, actorId: req.user!.id });
    res.status(204).send();
  }),
);

projectsRouter.get(
  '/:projectId/activities',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const logs = await prisma.activityLog.findMany({
      where: { projectId: req.project!.id },
      include: { actor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({
      data: logs.map((log) => ({
        id: log.id,
        action: log.action,
        taskId: log.taskId,
        actor: log.actor,
        metadata: log.metadata,
        createdAt: log.createdAt.toISOString(),
      })),
    });
  }),
);

projectsRouter.get(
  '/:projectId/analytics',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const rawDays = Number(req.query.days ?? 14);
    const days = Number.isInteger(rawDays) && rawDays >= 7 && rawDays <= 90 ? rawDays : 14;
    const data = await getAnalytics(req.project!.id, req.project!.workspaceId, days);
    res.json(data);
  }),
);

projectsRouter.get(
  '/:projectId/messages',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const data = await listProjectMessages(req.project!);
    res.json({ data });
  }),
);
