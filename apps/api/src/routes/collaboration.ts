import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { createCommentSchema } from '@teamflow/shared';
import { prisma } from '../db/prisma';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import { requireProjectAccess } from '../middleware/rbac';
import { createChatMessageWithAttachment } from '../modules/chat/chat.service';
import { createComment, listComments } from '../modules/comments/comment.service';
import { UPLOAD_DIR, upload } from '../modules/files/upload';
import { emitToProject } from '../realtime/events';
import { toAttachmentDto } from '../utils/serializers';

export const collaborationRouter = Router();
collaborationRouter.use(authenticate);

collaborationRouter.get(
  '/:projectId/tasks/:taskId/comments',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.taskId, projectId: req.params.projectId },
    });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    res.json({ data: await listComments(task.id) });
  }),
);

collaborationRouter.post(
  '/:projectId/tasks/:taskId/comments',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const { body } = createCommentSchema.parse(req.body);
    const task = await prisma.task.findFirst({
      where: { id: req.params.taskId, projectId: req.params.projectId },
    });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

    const comment = await createComment({
      project: req.project!,
      taskId: task.id,
      taskTitle: task.title,
      author: { id: req.user!.id, name: req.user!.name },
      body,
    });
    res.status(201).json(comment);
  }),
);

collaborationRouter.get(
  '/:projectId/tasks/:taskId/attachments',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.taskId, projectId: req.params.projectId },
    });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

    const attachments = await prisma.attachment.findMany({
      where: { taskId: task.id },
      include: { uploader: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ data: attachments.map((a) => toAttachmentDto(a, req.params.projectId)) });
  }),
);

collaborationRouter.post(
  '/:projectId/tasks/:taskId/attachments',
  requireProjectAccess('MEMBER'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findFirst({
      where: { id: req.params.taskId, projectId: req.params.projectId },
    });
    if (!task) {
      if (req.file) fs.unlink(req.file.path, () => {});
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    }
    if (!req.file) throw new AppError(400, 'NO_FILE', 'Attach a file using the "file" field');

    const created = await prisma.attachment.create({
      data: {
        uploaderId: req.user!.id,
        taskId: task.id,
        filename: req.file.originalname.slice(0, 200),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        storageKey: req.file.filename,
      },
      include: { uploader: { select: { id: true, name: true } } },
    });
    const dto = toAttachmentDto(created, req.params.projectId);
    emitToProject(req.params.projectId, 'attachment:created', { taskId: task.id, attachment: dto });
    res.status(201).json(dto);
  }),
);

collaborationRouter.get(
  '/:projectId/attachments/:attachmentId',
  requireProjectAccess('VIEWER'),
  asyncHandler(async (req, res) => {
    const attachment = await prisma.attachment.findFirst({
      where: {
        id: req.params.attachmentId,
        OR: [
          { task: { projectId: req.params.projectId } },
          { message: { channel: { projectId: req.params.projectId } } },
        ],
      },
    });
    if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');

    const filePath = path.resolve(UPLOAD_DIR, attachment.storageKey);
    // Defense in depth: ensure the resolved path stays inside the upload directory.
    if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
      throw new AppError(404, 'FILE_MISSING', 'Stored file could not be found');
    }
    res.setHeader('Content-Disposition', 'inline');
    res.type(attachment.mimeType);
    res.sendFile(filePath);
  }),
);

collaborationRouter.delete(
  '/:projectId/attachments/:attachmentId',
  requireProjectAccess('MEMBER'),
  asyncHandler(async (req, res) => {
    const attachment = await prisma.attachment.findFirst({
      where: {
        id: req.params.attachmentId,
        OR: [
          { task: { projectId: req.params.projectId } },
          { message: { channel: { projectId: req.params.projectId } } },
        ],
      },
    });
    if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
    if (attachment.uploaderId !== req.user!.id && !['OWNER', 'ADMIN'].includes(req.workspaceRole ?? '')) {
      throw new AppError(403, 'FORBIDDEN', 'Only the uploader or an admin can delete this file');
    }

    await prisma.attachment.delete({ where: { id: attachment.id } });
    fs.unlink(path.resolve(UPLOAD_DIR, attachment.storageKey), () => {});
    emitToProject(req.params.projectId, 'attachment:deleted', {
      taskId: attachment.taskId,
      attachmentId: attachment.id,
    });
    res.status(204).send();
  }),
);

collaborationRouter.post(
  '/:projectId/chat/attachments',
  requireProjectAccess('MEMBER'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError(400, 'NO_FILE', 'Attach a file using the "file" field');
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    const message = await createChatMessageWithAttachment(
      req.project!,
      req.user!.id,
      req.file,
      caption,
    );
    emitToProject(req.params.projectId, 'chat:message', message);
    res.status(201).json(message);
  }),
);
