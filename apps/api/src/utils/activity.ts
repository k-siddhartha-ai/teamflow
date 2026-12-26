import type { ActivityAction, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { emitToProject } from '../realtime/events';

export async function logActivity(params: {
  workspaceId: string;
  projectId?: string;
  taskId?: string;
  actorId: string;
  action: ActivityAction;
  metadata?: Prisma.InputJsonValue;
}) {
  const entry = await prisma.activityLog.create({
    data: params,
    include: { actor: { select: { id: true, name: true } } },
  });
  const dto = {
    id: entry.id,
    action: entry.action,
    taskId: entry.taskId,
    actor: entry.actor,
    metadata: entry.metadata,
    createdAt: entry.createdAt.toISOString(),
  };
  if (params.projectId) emitToProject(params.projectId, 'activity:new', dto);
  return dto;
}
