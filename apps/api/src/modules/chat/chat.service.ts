import { z } from 'zod';
import type { Project, User } from '@prisma/client';
import type { MessageDto, MessageReactionDto } from '@teamflow/shared';
import { prisma } from '../../db/prisma';
import { toAttachmentDto, type AttachmentWithUploader } from '../../utils/serializers';

export type { MessageDto };

export const chatMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const chatEditSchema = z.object({
  projectId: z.string().cuid(),
  messageId: z.string().cuid(),
  body: chatMessageSchema.shape.body,
});

export const chatDeleteSchema = z.object({
  projectId: z.string().cuid(),
  messageId: z.string().cuid(),
});

export const chatReactSchema = z.object({
  projectId: z.string().cuid(),
  messageId: z.string().cuid(),
  emoji: z.string().min(1).max(16),
});

type MessageWithRelations = {
  id: string;
  body: string;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  author: Pick<User, 'id' | 'name'>;
  attachments: AttachmentWithUploader[];
  reactions: Array<{ emoji: string; user: { id: string; name: string } }>;
};

const messageInclude = {
  author: { select: { id: true, name: true } },
  attachments: { include: { uploader: { select: { id: true, name: true } } } },
  reactions: { include: { user: { select: { id: true, name: true } } } },
} as const;

function groupReactions(reactions: Array<{ emoji: string; user: { id: string; name: string } }>): MessageReactionDto[] {
  const map = new Map<string, Array<{ id: string; name: string }>>();
  for (const r of reactions) {
    const list = map.get(r.emoji) ?? [];
    list.push(r.user);
    map.set(r.emoji, list);
  }
  return [...map.entries()].map(([emoji, users]) => ({ emoji, users }));
}

function toMessageDto(message: MessageWithRelations, projectId: string): MessageDto {
  return {
    id: message.id,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt ? message.editedAt.toISOString() : null,
    deletedAt: message.deletedAt ? message.deletedAt.toISOString() : null,
    author: message.author,
    attachments: message.attachments.map((a) => toAttachmentDto(a, projectId)),
    reactions: groupReactions(message.reactions),
  };
}

async function getProjectChannel(project: Project) {
  const name = `project:${project.id}`;
  return prisma.channel.upsert({
    where: { workspaceId_name: { workspaceId: project.workspaceId, name } },
    update: {},
    create: { workspaceId: project.workspaceId, projectId: project.id, name },
  });
}

export async function listProjectMessages(project: Project): Promise<MessageDto[]> {
  const channel = await getProjectChannel(project);
  const messages = await prisma.message.findMany({
    where: { channelId: channel.id },
    include: messageInclude,
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  return messages.map((m) => toMessageDto(m, project.id));
}

export async function createProjectMessage(
  project: Project,
  authorId: string,
  body: string,
): Promise<MessageDto> {
  const channel = await getProjectChannel(project);
  const message = await prisma.message.create({
    data: { channelId: channel.id, authorId, body },
    include: messageInclude,
  });
  return toMessageDto(message, project.id);
}

export async function createChatMessageWithAttachment(
  project: Project,
  authorId: string,
  file: { originalname: string; mimetype: string; size: number; filename: string },
  caption: string,
): Promise<MessageDto> {
  const channel = await getProjectChannel(project);
  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: { channelId: channel.id, authorId, body: caption.slice(0, 2000) },
    });
    await tx.attachment.create({
      data: {
        uploaderId: authorId,
        messageId: created.id,
        filename: file.originalname.slice(0, 200),
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storageKey: file.filename,
      },
    });
    return tx.message.findUniqueOrThrow({ where: { id: created.id }, include: messageInclude });
  });
  return toMessageDto(message, project.id);
}

export async function editChatMessage(
  project: Project,
  userId: string,
  messageId: string,
  body: string,
): Promise<MessageDto | null> {
  const existing = await prisma.message.findFirst({
    where: { id: messageId, channel: { projectId: project.id }, deletedAt: null },
  });
  if (!existing || existing.authorId !== userId) return null;
  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { body, editedAt: new Date() },
    include: messageInclude,
  });
  return toMessageDto(updated, project.id);
}

export async function deleteChatMessage(
  project: Project,
  userId: string,
  messageId: string,
): Promise<boolean> {
  const existing = await prisma.message.findFirst({
    where: { id: messageId, channel: { projectId: project.id }, deletedAt: null },
  });
  // Like WhatsApp: only the author may delete their own message.
  if (!existing || existing.authorId !== userId) return false;
  await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt: new Date(), body: '' },
  });
  return true;
}

export async function toggleChatReaction(
  project: Project,
  userId: string,
  messageId: string,
  emoji: string,
): Promise<MessageDto | null> {
  const message = await prisma.message.findFirst({
    where: { id: messageId, channel: { projectId: project.id }, deletedAt: null },
  });
  if (!message) return null;
  const key = { messageId_userId_emoji: { messageId, userId, emoji } };
  const existing = await prisma.messageReaction.findUnique({ where: key });
  if (existing) {
    await prisma.messageReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.messageReaction.create({ data: { messageId, userId, emoji } });
  }
  const updated = await prisma.message.findUniqueOrThrow({
    where: { id: messageId },
    include: messageInclude,
  });
  return toMessageDto(updated, project.id);
}
