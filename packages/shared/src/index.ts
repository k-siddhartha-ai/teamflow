import { z } from 'zod';

// ---------------------------------------------------------------------------
// Enums – kept in sync with prisma/schema.prisma
// ---------------------------------------------------------------------------
export const WorkspaceRoleSchema = z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']);
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

export const TaskStatusSchema = z.enum(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TASK_STATUSES = TaskStatusSchema.options;
export const WORKSPACE_ROLES = WorkspaceRoleSchema.options;

// ---------------------------------------------------------------------------
// Auth DTOs
// ---------------------------------------------------------------------------
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Password must include uppercase, lowercase and a number'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------------------------------------------------------------------------
// Workspace / Project / Task DTOs
// ---------------------------------------------------------------------------
export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and hyphens')
    .min(2)
    .max(50),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(100),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,10}$/, 'Key must be 2-10 uppercase letters'),
  description: z.string().trim().max(2000).optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const createTaskSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(10000).optional(),
  status: TaskStatusSchema.default('TODO'),
  priority: TaskPrioritySchema.default('MEDIUM'),
  assigneeId: z.string().cuid().optional().nullable(),
  storyPoints: z.number().int().min(0).max(100).optional().nullable(),
  dueDate: z.string().datetime().optional().nullable(),
  parentTaskId: z.string().cuid().optional().nullable(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = createTaskSchema.partial().extend({
  version: z.number().int().positive(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// Client sends the neighbor task IDs; the server computes the fractional key
// from authoritative DB positions (never trusts a client-supplied order number).
export const moveTaskSchema = z.object({
  status: TaskStatusSchema,
  beforeTaskId: z.string().cuid().nullable().optional(),
  afterTaskId: z.string().cuid().nullable().optional(),
  version: z.number().int().positive(),
});
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

// ---------------------------------------------------------------------------
// Step 1: Auth & workspace DTOs
// ---------------------------------------------------------------------------
export interface UserDto {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDto;
  accessToken: string;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

export interface ProjectDto {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string | null;
  role: WorkspaceRole;
  taskCount: number;
  doneCount: number;
}

export interface TaskDto {
  id: string;
  projectId: string;
  number: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: string;
  storyPoints: number | null;
  dueDate: string | null;
  assigneeId: string | null;
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessageReactionDto {
  emoji: string;
  users: Array<{ id: string; name: string }>;
}

export interface MessageDto {
  id: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  author: { id: string; name: string };
  attachments: AttachmentDto[];
  reactions: MessageReactionDto[];
}

export interface CommentDto {
  id: string;
  body: string;
  author: { id: string; name: string };
  createdAt: string;
}

export interface AttachmentDto {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploaderId: string;
  uploader: { id: string; name: string };
  createdAt: string;
  url: string;
  /** Short-lived signed URL usable directly in <img> tags. */
  previewUrl?: string;
}

export interface NotificationDto {
  id: string;
  type: 'TASK_ASSIGNED' | 'TASK_MOVED' | 'COMMENT_MENTION' | 'PROJECT_INVITE';
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ActivityDto {
  id: string;
  action: 'CREATED' | 'UPDATED' | 'MOVED' | 'DELETED' | 'COMMENTED' | 'ASSIGNED';
  taskId: string | null;
  actor: { id: string; name: string };
  metadata: unknown;
  createdAt: string;
}

export const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 1,
  MEMBER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export function hasRole(actual: WorkspaceRole, minimum: WorkspaceRole): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[minimum];
}

// ---------------------------------------------------------------------------
// Step 6: AI DTOs
// ---------------------------------------------------------------------------
export const aiBreakdownRequestSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
});
export type AiBreakdownRequest = z.infer<typeof aiBreakdownRequestSchema>;

export const aiTaskDescriptionRequestSchema = z.object({
  title: z.string().trim().min(2).max(200),
  context: z.string().trim().max(1000).optional(),
});
export type AiTaskDescriptionRequest = z.infer<typeof aiTaskDescriptionRequestSchema>;

export const aiShareSchema = z.object({
  text: z.string().trim().min(1).max(4000),
});

export const aiApplySuggestionSchema = z.object({
  taskId: z.string().cuid(),
  assigneeId: z.string().cuid(),
});

export interface AiSummary {
  headline: string;
  summary: string;
  highlights: string[];
  risks: string[];
  nextSteps: string[];
}

export interface AiBreakdown {
  description: string;
  subtasks: Array<{ title: string; priority: TaskPriority; storyPoints: number }>;
}

export interface AiTaskDescription {
  description: string;
  acceptanceCriteria: string[];
  suggestedPriority: TaskPriority;
  estimatedPoints: number;
  subtasks: Array<{ title: string; priority: TaskPriority; storyPoints: number }>;
}

export interface AiWorkloadSuggestion {
  taskId: string;
  taskTitle: string;
  fromMember: string | null;
  toMember: string;
  toMemberId: string;
  reason: string;
  impactPoints: number;
}

export interface AiMeta {
  provider: string;
  cached: boolean;
  fallback: boolean;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Common API response shapes
// ---------------------------------------------------------------------------
export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    limit: number;
    offset: number;
  };
}
