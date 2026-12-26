import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { clearRuntimeSettings, getEffectiveAiConfig, setRuntimeSettings } from '../modules/ai/runtimeConfig';

export const aiSettingsRouter = Router();
aiSettingsRouter.use(authenticate);

const settingsSchema = z.object({
  aiApiKey: z.string().trim().max(300).optional(),
  aiBaseUrl: z.string().url().optional(),
  aiModel: z.string().trim().max(120).optional(),
  aiImageModel: z.string().trim().max(120).optional(),
  searchApiUrl: z.string().url().optional(),
  searchApiKey: z.string().trim().max(300).optional(),
});

function status() {
  const cfg = getEffectiveAiConfig();
  return {
    aiConnected: Boolean(cfg.aiApiKey),
    searchConnected: Boolean(cfg.searchApiUrl && cfg.searchApiKey),
    aiProvider: cfg.aiApiKey ? cfg.aiModel : 'free-llm + wikipedia-live + offline',
    runtimeConfigured: cfg.runtimeConfigured,
  };
}

async function requireAdmin(userId: string) {
  // Only owners/admins of a shared workspace (more than one member) may set global keys.
  const memberships = await prisma.membership.findMany({
    where: { userId, role: { in: ['OWNER', 'ADMIN'] } },
    include: { workspace: { include: { _count: { select: { memberships: true } } } } },
  });
  if (!memberships.some((m) => m.workspace._count.memberships > 1)) {
    throw new AppError(403, 'FORBIDDEN', 'Only owners or admins of a team workspace can configure AI keys');
  }
}

aiSettingsRouter.get('/status', (_req, res) => {
  res.json(status());
});

aiSettingsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    await requireAdmin(req.user!.id);
    setRuntimeSettings(settingsSchema.parse(req.body));
    res.json(status());
  }),
);

aiSettingsRouter.delete(
  '/',
  asyncHandler(async (req, res) => {
    await requireAdmin(req.user!.id);
    clearRuntimeSettings();
    res.json(status());
  }),
);
