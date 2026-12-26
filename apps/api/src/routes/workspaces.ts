import { Router } from 'express';
import { z } from 'zod';
import { createWorkspaceSchema, WorkspaceRoleSchema } from '@teamflow/shared';
import { prisma } from '../db/prisma';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { requireWorkspaceRole } from '../middleware/rbac';

export const workspacesRouter = Router();

workspacesRouter.use(authenticate);

workspacesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const memberships = await prisma.membership.findMany({
      where: { userId: req.user!.id },
      include: { workspace: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      data: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.role,
      })),
    });
  }),
);

workspacesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = createWorkspaceSchema.parse(req.body);
    const existing = await prisma.workspace.findUnique({ where: { slug: input.slug } });
    if (existing) throw new AppError(409, 'SLUG_TAKEN', 'That workspace URL is already taken');

    const workspace = await prisma.workspace.create({
      data: {
        name: input.name,
        slug: input.slug,
        memberships: { create: { userId: req.user!.id, role: 'OWNER' } },
      },
    });
    res.status(201).json({ id: workspace.id, name: workspace.name, slug: workspace.slug, role: 'OWNER' });
  }),
);

workspacesRouter.get(
  '/:workspaceId/members',
  requireWorkspaceRole('VIEWER'),
  asyncHandler(async (req, res) => {
    const members = await prisma.membership.findMany({
      where: { workspaceId: req.params.workspaceId },
      include: {
        user: { select: { id: true, email: true, name: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      data: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.createdAt.toISOString() })),
    });
  }),
);

const updateRoleSchema = z.object({ role: WorkspaceRoleSchema });

workspacesRouter.patch(
  '/:workspaceId/members/:userId',
  requireWorkspaceRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { role } = updateRoleSchema.parse(req.body);
    const workspaceId = req.params.workspaceId;
    const targetUserId = req.params.userId;

    const target = await prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!target) throw new AppError(404, 'MEMBER_NOT_FOUND', 'User is not a member of this workspace');

    // Only an OWNER may grant or revoke OWNER.
    if ((target.role === 'OWNER' || role === 'OWNER') && req.workspaceRole !== 'OWNER') {
      throw new AppError(403, 'FORBIDDEN', 'Only an owner can manage owner roles');
    }

    // Never leave a workspace without an owner.
    if (target.role === 'OWNER' && role !== 'OWNER') {
      const ownerCount = await prisma.membership.count({ where: { workspaceId, role: 'OWNER' } });
      if (ownerCount <= 1) {
        throw new AppError(400, 'LAST_OWNER', 'A workspace must have at least one owner');
      }
    }

    const updated = await prisma.membership.update({
      where: { id: target.id },
      data: { role },
    });
    res.json({ userId: updated.userId, role: updated.role });
  }),
);
