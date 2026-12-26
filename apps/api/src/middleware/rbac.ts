import type { RequestHandler } from 'express';
import { hasRole, type WorkspaceRole } from '@teamflow/shared';
import type { Project } from '@prisma/client';
import { prisma } from '../db/prisma';
import { AppError } from './error';

export async function resolveWorkspaceRole(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceRole | null> {
  const membership = await prisma.membership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  return membership?.role ?? null;
}

export function requireWorkspaceRole(minimum: WorkspaceRole): RequestHandler {
  return async (req, _res, next) => {
    try {
      const workspaceId = req.params.workspaceId;
      if (!workspaceId) {
        throw new AppError(400, 'MISSING_WORKSPACE', 'Workspace ID is required');
      }
      const role = await resolveWorkspaceRole(req.user!.id, workspaceId);
      if (!role || !hasRole(role, minimum)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action');
      }
      req.workspaceRole = role;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export async function resolveProjectRole(
  userId: string,
  project: Project,
): Promise<WorkspaceRole | null> {
  const override = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: project.id, userId } },
  });
  return override?.role ?? (await resolveWorkspaceRole(userId, project.workspaceId));
}

export function requireProjectAccess(minimum: WorkspaceRole): RequestHandler {
  return async (req, _res, next) => {
    try {
      const project = await prisma.project.findUnique({
        where: { id: req.params.projectId },
      });
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');

      const role = await resolveProjectRole(req.user!.id, project);
      if (!role || !hasRole(role, minimum)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action');
      }
      req.project = project;
      req.workspaceRole = role;
      next();
    } catch (error) {
      next(error);
    }
  };
}
