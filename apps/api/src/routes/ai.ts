import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { aiBreakdownRequestSchema } from '@teamflow/shared';
import { upload } from '../modules/files/upload';
import { generateAiDocument, generateAiImage, generateAiPresentation, saveAiDocument } from '../modules/ai/media.service';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/error';
import { requireProjectAccess } from '../middleware/rbac';
import { clearConversation, copilotAskSchema, getConversation, handleCopilotAsk } from '../modules/ai/copilot.service';
import { emitToProject } from '../realtime/events';
import {
  applyWorkloadSuggestion,
  generateBreakdown,
  generateSummary,
  generateTaskDescription,
  optimizeWorkload,
  shareToTeamChat,
} from '../modules/ai/ai.service';

export const aiRouter = Router();
aiRouter.use(authenticate);

aiRouter.post(
  '/:projectId/ai/documents',
  requireProjectAccess('MEMBER'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: { code: 'NO_FILE', message: 'Attach a document or image' } });
      return;
    }
    const doc = await saveAiDocument({
      projectId: req.project!.id,
      uploaderId: req.user!.id,
      file: req.file,
    });
    res.status(201).json(doc);
  }),
);

aiRouter.post(
  '/:projectId/ai/presentation',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({ prompt: z.string().trim().min(2).max(1000), slides: z.number().int().min(2).max(12).default(5) })
      .parse(req.body);
    res.status(201).json(
      await generateAiPresentation({
        projectId: req.project!.id,
        userId: req.user!.id,
        prompt: input.prompt,
        slides: input.slides,
      }),
    );
  }),
);

aiRouter.post(
  '/:projectId/ai/documents/generate',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        prompt: z.string().trim().min(2).max(1000),
        format: z.enum(['pdf', 'docx', 'md', 'txt']).default('pdf'),
        pages: z.number().int().min(1).max(12).optional(),
      })
      .parse(req.body);
    const doc = await generateAiDocument({
      projectId: req.project!.id,
      userId: req.user!.id,
      prompt: input.prompt,
      format: input.format,
      pages: input.pages,
    });
    res.status(201).json(doc);
  }),
);

aiRouter.post(
  '/:projectId/ai/image',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({ prompt: z.string().trim().min(2).max(1000), style: z.string().max(30).optional() })
      .parse(req.body);
    res.status(201).json(
      await generateAiImage({
        projectId: req.project!.id,
        userId: req.user!.id,
        prompt: input.prompt,
        style: input.style,
      }),
    );
  }),
);

aiRouter.get(
  '/:projectId/ai/conversation',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    res.json({ data: await getConversation(req.project!.id, req.user!.id) });
  }),
);

aiRouter.delete(
  '/:projectId/ai/conversation',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    await clearConversation(req.project!.id, req.user!.id);
    res.status(204).send();
  }),
);

/** Serverless streaming equivalent of socket 'ai:ask' — relays chunks via Supabase Realtime. */
aiRouter.post(
  '/:projectId/ai/chat',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const { prompt, documentId } = copilotAskSchema.parse(req.body);
    const requestId = randomUUID();
    const projectId = req.params.projectId;
    // Serialize all realtime broadcasts so chunks can never overtake ai:done.
    let chain = emitToProject(projectId, 'ai:start', { requestId, prompt });
    let buffered = '';
    let lastSent = 0;
    const result = await handleCopilotAsk({
      project: req.project!,
      user: req.user!,
      prompt,
      documentId,
      signal: AbortSignal.timeout(55_000),
      onStart: () => {
        chain = chain.then(() => emitToProject(projectId, 'ai:thinking', { requestId }));
      },
      onChunk: (text) => {
        buffered += text;
        const now = Date.now();
        if (now - lastSent > 180) {
          const payload = buffered;
          buffered = '';
          lastSent = now;
          chain = chain.then(() => emitToProject(projectId, 'ai:chunk', { requestId, text: payload }));
        }
      },
    });
    if (buffered) {
      const payload = buffered;
      chain = chain.then(() => emitToProject(projectId, 'ai:chunk', { requestId, text: payload }));
    }
    await chain;
    await emitToProject(projectId, 'ai:done', { requestId, ...result });
    res.json({ requestId, ...result });
  }),
);

aiRouter.post(
  '/:projectId/ai/summary',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    res.json(await generateSummary(req.project!, req.user!.id));
  }),
);

aiRouter.post(
  '/:projectId/ai/breakdown',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const input = aiBreakdownRequestSchema.parse(req.body);
    res.json(await generateBreakdown(req.project!, req.user!.id, input));
  }),
);

aiRouter.post(
  '/:projectId/ai/workload',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    res.json(await optimizeWorkload(req.project!, req.user!.id));
  }),
);

aiRouter.post(
  '/:projectId/ai/task-description',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    res.json(await generateTaskDescription(req.project!, req.user!.id, req.body));
  }),
);

aiRouter.post(
  '/:projectId/ai/share',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    res.status(201).json(await shareToTeamChat(req.project!, req.user!, req.body));
  }),
);

aiRouter.post(
  '/:projectId/ai/workload/apply',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    res.json(await applyWorkloadSuggestion(req.project!, req.user!, req.body));
  }),
);
