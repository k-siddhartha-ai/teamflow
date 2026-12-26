import type { Attachment, Task, User } from '@prisma/client';
import type { AttachmentDto, TaskDto } from '@teamflow/shared';
import { signAttachmentToken } from './tokens';

export type TaskWithAssignee = Task & {
  assignee: Pick<User, 'id' | 'name' | 'avatarUrl'> | null;
};

export function toTaskDto(task: TaskWithAssignee): TaskDto {
  return {
    id: task.id,
    projectId: task.projectId,
    number: task.number,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    position: task.position,
    storyPoints: task.storyPoints,
    dueDate: task.dueDate ? task.dueDate.toISOString() : null,
    assigneeId: task.assigneeId,
    assignee: task.assignee,
    version: task.version,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export type AttachmentWithUploader = Attachment & {
  uploader: Pick<User, 'id' | 'name'>;
};

export function toAttachmentDto(attachment: AttachmentWithUploader, projectId: string): AttachmentDto {
  return {
    id: attachment.id,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    uploaderId: attachment.uploaderId,
    uploader: attachment.uploader,
    createdAt: attachment.createdAt.toISOString(),
    url: `/api/v1/projects/${projectId}/attachments/${attachment.id}`,
    previewUrl: `/api/v1/attachments/${attachment.id}?token=${signAttachmentToken(attachment.id)}`,
  };
}
