import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { UPLOAD_DIR } from './modules/files/upload';
import { AppError, asyncHandler, errorHandler, notFoundHandler } from './middleware/error';
import { getMetrics, requestMetrics } from './middleware/metrics';
import { requestId } from './middleware/requestId';
import { originGuard } from './middleware/security';
import { aiRouter } from './routes/ai';
import { aiSettingsRouter } from './routes/aiSettings';
import { authRouter } from './routes/auth';
import { collaborationRouter } from './routes/collaboration';
import { healthRouter } from './routes/health';
import { notificationsRouter } from './routes/notifications';
import { projectsRouter } from './routes/projects';
import { workspacesRouter } from './routes/workspaces';
import { verifyAttachmentToken } from './utils/tokens';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: { maxAge: 31_536_000, includeSubDomains: true },
      // Split-domain deploys load signed images cross-origin from the API host.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: env.WEB_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(requestId);
  app.use(requestMetrics);
  app.use(originGuard);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.NODE_ENV === 'test' ? 100_000 : 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } },
    }),
  );

  app.use('/health', healthRouter);
  app.get('/metrics', (_req, res) => {
    res.json(getMetrics());
  });
  app.get('/api/v1', (_req, res) => {
    res.json({ name: 'TeamFlow API', version: '1.0.0' });
  });
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/workspaces', workspacesRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/projects', collaborationRouter);
  app.use('/api/v1/projects', aiRouter);
  app.use('/api/v1/notifications', notificationsRouter);

  // Short-lived signed preview URL for inline <img> rendering (browsers cannot send Bearer headers).
  app.get(
    '/api/v1/attachments/:attachmentId',
    asyncHandler(async (req, res) => {
      verifyAttachmentToken(String(req.query.token ?? ''), req.params.attachmentId);
      const attachment = await prisma.attachment.findUnique({
        where: { id: req.params.attachmentId },
      });
      if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
      const filePath = path.resolve(UPLOAD_DIR, attachment.storageKey);
      if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
        throw new AppError(404, 'FILE_MISSING', 'Stored file could not be found');
      }
      res.setHeader('Content-Disposition', 'inline');
      res.type(attachment.mimeType);
      res.sendFile(filePath);
    }),
  );

  // Signed preview URL for AI-generated images.
  app.get(
    '/api/v1/ai/images/:imageId',
    asyncHandler(async (req, res) => {
      verifyAttachmentToken(String(req.query.token ?? ''), req.params.imageId);
      const image = await prisma.aiGeneratedImage.findUnique({ where: { id: req.params.imageId } });
      if (!image) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Generated image not found');
      const { resolveGeneratedImagePath } = await import('./modules/ai/media.service');
      const filePath = resolveGeneratedImagePath(image.storageKey);
      if (!fs.existsSync(filePath)) throw new AppError(404, 'FILE_MISSING', 'Image file missing');
      res.setHeader('Content-Disposition', 'inline');
      res.type(image.mimeType);
      res.sendFile(filePath);
    }),
  );

  // Signed preview/download URL for AI-generated PDF/Markdown documents.
  app.get(
    '/api/v1/ai/documents/:documentId',
    asyncHandler(async (req, res) => {
      const doc = await prisma.aiGeneratedDocument.findUnique({ where: { id: req.params.documentId } });
      if (!doc) throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Generated document not found');

      // Persisted conversation history keeps the original signed URL. When that URL
      // expires, allow an authenticated project member (Bearer header sent by the
      // frontend download helper) to re-authorize the same document without re-signing.
      let authorized = false;
      try {
        verifyAttachmentToken(String(req.query.token ?? ''), doc.id);
        authorized = true;
      } catch {
        const authHeader = req.header('authorization');
        if (authHeader?.startsWith('Bearer ')) {
          try {
            const { verifyAccessToken } = await import('./utils/tokens');
            const user = verifyAccessToken(authHeader.slice(7));
            const member = await prisma.projectMember.findUnique({
              where: { projectId_userId: { projectId: doc.projectId, userId: user.sub } },
            });
            authorized = Boolean(member) || doc.userId === user.sub;
          } catch {
            authorized = false;
          }
        }
      }
      if (!authorized) {
        throw new AppError(401, 'INVALID_ATTACHMENT_TOKEN', 'This file preview link is invalid or expired');
      }
      const { resolveGeneratedDocumentPath } = await import('./modules/ai/media.service');
      const filePath = resolveGeneratedDocumentPath(doc.storageKey);
      if (!fs.existsSync(filePath)) throw new AppError(404, 'FILE_MISSING', 'Document file missing');
      const mime =
        doc.format === 'pdf'
          ? 'application/pdf'
          : doc.format === 'pptx'
            ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            : doc.format === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : doc.format === 'md'
                ? 'text/markdown'
                : 'text/plain';
      res.type(mime);
      res.setHeader('Content-Disposition', doc.format === 'pptx' || doc.format === 'docx' ? 'attachment' : 'inline');
      res.sendFile(filePath);
    }),
  );

  // Settings must come after signed preview routes (aiSettingsRouter requires Bearer auth).
  app.use('/api/v1/ai/settings', aiSettingsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
