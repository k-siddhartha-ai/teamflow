import type { Project, User } from '@prisma/client';
import type { CommentDto } from '@teamflow/shared';
import { prisma } from '../../db/prisma';
import { emitToProject } from '../../realtime/events';
import { logActivity } from '../../utils/activity';
import { notify } from '../notifications/notification.service';

type CommentWithAuthor = {
  id: string;
  body: string;
  createdAt: Date;
  author: Pick<User, 'id' | 'name'>;
};

function toCommentDto(comment: CommentWithAuthor): CommentDto {
  return {
    id: comment.id,
    body: comment.body,
    author: comment.author,
    createdAt: comment.createdAt.toISOString(),
  };
}

/** Resolves @handle mentions against workspace members (email prefix or first name). */
export function parseMentions(
  body: string,
  members: Array<{ id: string; name: string; email: string }>,
  authorId: string,
): string[] {
  const handles = [...body.matchAll(/@([a-zA-Z0-9._-]+)/g)].map((match) => match[1].toLowerCase());
  const mentioned = new Set<string>();
  for (const handle of handles) {
    const member = members.find(
      (m) =>
        m.email.split('@')[0].toLowerCase() === handle ||
        m.name.toLowerCase().split(/\s+/)[0] === handle,
    );
    if (member && member.id !== authorId) mentioned.add(member.id);
  }
  return [...mentioned];
}

export async function listComments(taskId: string): Promise<CommentDto[]> {
  const comments = await prisma.comment.findMany({
    where: { taskId },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' },
  });
  return comments.map(toCommentDto);
}

export async function createComment(params: {
  project: Project;
  taskId: string;
  taskTitle: string;
  author: Pick<User, 'id' | 'name'>;
  body: string;
}): Promise<CommentDto> {
  const { project, taskId, taskTitle, author, body } = params;
  const comment = await prisma.comment.create({
    data: { taskId, authorId: author.id, body },
    include: { author: { select: { id: true, name: true } } },
  });
  const dto = toCommentDto(comment);
  emitToProject(project.id, 'comment:created', { taskId, comment: dto });

  const memberships = await prisma.membership.findMany({
    where: { workspaceId: project.workspaceId },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  const mentionedIds = parseMentions(
    body,
    memberships.map((m) => m.user),
    author.id,
  );
  for (const userId of mentionedIds) {
    await notify({
      userId,
      type: 'COMMENT_MENTION',
      title: `${author.name} mentioned you`,
      body: `In ${project.key} · "${taskTitle}": ${body.slice(0, 140)}`,
      link: `/projects/${project.id}/board?task=${taskId}`,
      metadata: { taskId, projectId: project.id },
    });
  }

  await logActivity({
    workspaceId: project.workspaceId,
    projectId: project.id,
    taskId,
    actorId: author.id,
    action: 'COMMENTED',
    metadata: { title: taskTitle, preview: body.slice(0, 100) },
  });
  return dto;
}
