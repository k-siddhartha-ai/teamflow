import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  hasRole,
  type MessageDto,
  TASK_STATUSES,
  TaskPrioritySchema,
  type ActivityDto,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
  type WorkspaceRole,
} from '@teamflow/shared';
import {
  Activity,
  BarChart3,
  CalendarClock,
  Check,
  Download,
  FileText,
  GripVertical,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import AIAssistantModal from '../components/AIAssistantModal';
import AppHeader from '../components/AppHeader';
import TaskModal from '../components/TaskModal';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { API_ORIGIN, ApiError, absoluteApiUrl, apiRequest, downloadAuthenticatedFile, getAccessToken } from '../lib/api';

const STATUS_META: Record<TaskStatus, { label: string; dot: string; accent: string; bg: string }> = {
  TODO: { label: 'To Do', dot: 'bg-slate-400', accent: 'bg-slate-400', bg: 'bg-slate-100/70' },
  IN_PROGRESS: { label: 'In Progress', dot: 'bg-indigo-500', accent: 'bg-indigo-500', bg: 'bg-indigo-50/60' },
  IN_REVIEW: { label: 'In Review', dot: 'bg-amber-500', accent: 'bg-amber-500', bg: 'bg-amber-50/60' },
  DONE: { label: 'Done', dot: 'bg-emerald-500', accent: 'bg-emerald-500', bg: 'bg-emerald-50/60' },
};

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-sky-100 text-sky-700',
  HIGH: 'bg-amber-100 text-amber-700',
  URGENT: 'bg-rose-100 text-rose-700',
};

const ACTIVITY_STYLE: Record<string, { color: string; label: string }> = {
  CREATED: { color: 'bg-sky-100 text-sky-700', label: 'created' },
  UPDATED: { color: 'bg-indigo-100 text-indigo-700', label: 'updated' },
  MOVED: { color: 'bg-amber-100 text-amber-700', label: 'moved' },
  COMMENTED: { color: 'bg-emerald-100 text-emerald-700', label: 'commented on' },
  ASSIGNED: { color: 'bg-purple-100 text-purple-700', label: 'assigned' },
  DELETED: { color: 'bg-rose-100 text-rose-700', label: 'deleted' },
};

interface MemberDto {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮', '🙏', '🔥', '✅', '👏', '😊', '🚀', '💯'];

interface PresenceUser {
  userId: string;
  name: string;
  email: string;
}
interface TypingUser {
  userId: string;
  name: string;
}
interface ProjectInfo {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string | null;
  role: WorkspaceRole;
}
interface AckResponse {
  ok: boolean;
  code?: string;
  message?: string;
  data?: MessageDto;
}

function resultingOrder(
  column: TaskDto[],
  taskId: string,
  beforeId: string | null,
  afterId: string | null,
): string[] {
  const ids = column.filter((t) => t.id !== taskId).map((t) => t.id);
  let insertAt = ids.length;
  if (afterId) {
    const idx = ids.indexOf(afterId);
    if (idx >= 0) insertAt = idx;
  } else if (beforeId) {
    const idx = ids.indexOf(beforeId);
    if (idx >= 0) insertAt = idx + 1;
  }
  return [...ids.slice(0, insertAt), taskId, ...ids.slice(insertAt)];
}

function initials(name: string) {
  return name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

function TaskCard({
  task,
  canEdit,
  onOpen,
}: {
  task: TaskDto;
  canEdit: boolean;
  onOpen: (task: TaskDto) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !canEdit,
  });
  const overdue = task.dueDate && task.status !== 'DONE' && new Date(task.dueDate) < new Date();

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all duration-150 ${
        canEdit ? 'hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-[0_8px_20px_rgba(79,70,229,0.1)]' : ''
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-start gap-1">
        {canEdit && (
          <button
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="mt-0.5 rounded p-0.5 text-slate-300 opacity-60 transition group-hover:opacity-100 hover:text-indigo-500 cursor-grab active:cursor-grabbing"
            aria-label="Drag task"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <button onClick={() => onOpen(task)} className="text-left flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-semibold text-slate-400">TASK-{task.number}</span>
            {overdue && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600">
                <CalendarClock className="h-2.5 w-2.5" /> Overdue
              </span>
            )}
          </div>
          <p className="text-sm font-semibold text-slate-800 leading-snug mt-1 break-words group-hover:text-indigo-700 transition">
            {task.title}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 mt-3">
            <span className={`badge ${PRIORITY_STYLE[task.priority]}`}>{task.priority}</span>
            {task.storyPoints != null && (
              <span className="badge bg-slate-100 text-slate-600">{task.storyPoints} pts</span>
            )}
            {task.assignee ? (
              <span className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-500 truncate max-w-[110px]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[9px] font-bold text-white">
                  {initials(task.assignee.name)}
                </span>
                <span className="truncate">{task.assignee.name.split(' ')[0]}</span>
              </span>
            ) : (
              <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300 text-[10px] text-slate-400">
                ?
              </span>
            )}
          </div>
        </button>
      </div>
    </div>
  );
}

function Column({
  status,
  tasks,
  canEdit,
  onOpenTask,
  onAddClick,
}: {
  status: TaskStatus;
  tasks: TaskDto[];
  canEdit: boolean;
  onOpenTask: (task: TaskDto) => void;
  onAddClick: (status: TaskStatus) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${status}` });
  const meta = STATUS_META[status];

  return (
    <div
      ref={setNodeRef}
      className={`overflow-hidden rounded-xl border transition-all ${
        isOver ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200/80'
      } ${meta.bg}`}
    >
      <div className={`h-1 ${meta.accent}`} />
      <div className="p-3">
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              {meta.label}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-500 shadow-sm">
              {tasks.length}
            </span>
            {canEdit && (
              <button
                onClick={() => onAddClick(status)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-indigo-600"
                aria-label={`Add task to ${meta.label}`}
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2.5 min-h-[360px]">
            {tasks.map((task) => (
              <TaskCard key={task.id} task={task} canEdit={canEdit} onOpen={onOpenTask} />
            ))}
            {tasks.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300/80 py-10 text-center text-xs text-slate-400">
                Drop a task here
              </div>
            )}
          </div>
        </SortableContext>
      </div>
    </div>
  );
}

export default function BoardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuth();
  const { socket } = useSocket();
  const myId = user?.id;

  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTask, setActiveTask] = useState<TaskDto | null>(null);
  const [addStatus, setAddStatus] = useState<TaskStatus | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('MEDIUM');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [editingTask, setEditingTask] = useState<TaskDto | null>(null);
  const [presence, setPresence] = useState<PresenceUser[]>([]);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [readReceipts, setReadReceipts] = useState<Array<{ userId: string; name: string; at: string }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [actionMenuFor, setActionMenuFor] = useState<string | null>(null);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sideTab, setSideTab] = useState<'chat' | 'activity'>('chat');
  const [aiOpen, setAiOpen] = useState(() => new URLSearchParams(window.location.search).has('ai'));
  const [query, setQuery] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const pendingPreviewUrl = useMemo(
    () => (pendingFile ? URL.createObjectURL(pendingFile) : null),
    [pendingFile],
  );
  useEffect(() => () => {
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
  }, [pendingPreviewUrl]);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActiveRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const flash = useCallback((message: string) => {
    setNotice(message);
    setTimeout(() => setNotice(''), 3500);
  }, []);

  const loadBoard = useCallback(async () => {
    if (!projectId) return;
    try {
      const [projRes, taskRes, actRes, msgRes] = await Promise.all([
        apiRequest<{ project: ProjectInfo }>(`/projects/${projectId}`),
        apiRequest<{ data: TaskDto[] }>(`/projects/${projectId}/tasks`),
        apiRequest<{ data: ActivityDto[] }>(`/projects/${projectId}/activities`),
        apiRequest<{ data: MessageDto[] }>(`/projects/${projectId}/messages`),
      ]);
      setProject(projRes.project);
      setTasks(taskRes.data);
      setActivities(actRes.data);
      setMessages(msgRes.data);
      const memberRes = await apiRequest<{ data: MemberDto[] }>(
        `/workspaces/${projRes.project.workspaceId}/members`,
      );
      setMembers(memberRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load board');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (!projectId || !socket) return;

    const join = () =>
      socket.emit('project:join', { projectId }, (res: AckResponse) => {
        if (res && !res.ok) setError(res.message ?? 'Could not join real-time room');
      });
    if (socket.connected) join();
    socket.on('connect', join);

    const onPresence = ({ users }: { users: PresenceUser[] }) => setPresence(users);
    const upsertTask = ({ task }: { task: TaskDto }) =>
      setTasks((prev) =>
        prev.some((t) => t.id === task.id) ? prev.map((t) => (t.id === task.id ? task : t)) : [...prev, task],
      );
    const onTaskDeleted = ({ taskId: deletedId }: { taskId: string }) =>
      setTasks((prev) => prev.filter((t) => t.id !== deletedId));
    const onActivity = (entry: ActivityDto) =>
      setActivities((prev) => [entry, ...prev].slice(0, 30));
    const onChat = (message: MessageDto) =>
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    const onChatEdited = (message: MessageDto) =>
      setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
    const onChatDeleted = ({ messageId: removedId }: { messageId: string }) =>
      setMessages((prev) =>
        prev.map((m) =>
          m.id === removedId ? { ...m, body: '', attachments: [], reactions: [], deletedAt: new Date().toISOString() } : m,
        ),
      );
    const onChatReaction = (message: MessageDto) =>
      setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
    const onChatSync = (snapshot: MessageDto[]) => setMessages(snapshot);
    const onTyping = ({ userId, name, typing }: TypingUser & { typing: boolean }) =>
      setTypingUsers((prev) =>
        typing
          ? userId === myId
            ? prev
            : [...prev.filter((u) => u.userId !== userId), { userId, name }]
          : prev.filter((u) => u.userId !== userId),
      );
    const onChatRead = (receipt: { userId: string; name: string; at: string }) =>
      setReadReceipts((prev) => [...prev.filter((r) => r.userId !== receipt.userId), receipt]);
    const onError = (reason: unknown) =>
      setError(typeof reason === 'string' ? reason : 'Real-time connection error');

    socket.on('chat:read', onChatRead);
    socket.on('presence:update', onPresence);
    socket.on('task:created', upsertTask);
    socket.on('task:updated', upsertTask);
    socket.on('task:moved', upsertTask);
    socket.on('task:deleted', onTaskDeleted);
    socket.on('activity:new', onActivity);
    socket.on('chat:message', onChat);
    socket.on('chat:edited', onChatEdited);
    socket.on('chat:deleted', onChatDeleted);
    socket.on('chat:reaction', onChatReaction);
    socket.on('chat:sync', onChatSync);
    socket.on('typing:update', onTyping);
    socket.on('error', onError);

    return () => {
      if (typingActiveRef.current) socket.emit('typing:stop', { projectId });
      socket.emit('project:leave', { projectId });
      socket.off('connect', join);
      socket.off('presence:update', onPresence);
      socket.off('task:created', upsertTask);
      socket.off('task:updated', upsertTask);
      socket.off('task:moved', upsertTask);
      socket.off('task:deleted', onTaskDeleted);
      socket.off('activity:new', onActivity);
      socket.off('chat:message', onChat);
      socket.off('chat:edited', onChatEdited);
      socket.off('chat:deleted', onChatDeleted);
      socket.off('chat:reaction', onChatReaction);
      socket.off('chat:sync', onChatSync);
      socket.off('chat:read', onChatRead);
      socket.off('typing:update', onTyping);
      socket.off('error', onError);
    };
  }, [projectId, socket, myId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingUsers, sideTab]);

  const canEdit = project ? hasRole(project.role, 'MEMBER') : false;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const visibleTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (query && !`${t.title} ${t.number}`.toLowerCase().includes(query.toLowerCase())) return false;
        if (filterAssignee && t.assigneeId !== filterAssignee) return false;
        if (filterPriority && t.priority !== filterPriority) return false;
        return true;
      }),
    [tasks, query, filterAssignee, filterPriority],
  );

  function handleDragStart(event: DragStartEvent) {
    setActiveTask(tasks.find((t) => t.id === String(event.active.id)) ?? null);
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = event;
    if (!over || !canEdit || !projectId) return;

    const task = tasks.find((t) => t.id === String(active.id));
    if (!task) return;

    let targetStatus: TaskStatus;
    let beforeTaskId: string | null = null;
    let afterTaskId: string | null = null;
    const overId = String(over.id);

    if (overId.startsWith('column:')) {
      targetStatus = overId.slice(7) as TaskStatus;
      const column = tasks.filter((t) => t.status === targetStatus && t.id !== task.id);
      beforeTaskId = column.at(-1)?.id ?? null;
    } else {
      const overTask = tasks.find((t) => t.id === overId);
      if (!overTask) return;
      targetStatus = overTask.status;
      const column = tasks.filter((t) => t.status === targetStatus && t.id !== task.id);
      const overIndex = column.findIndex((t) => t.id === overId);
      const isBelow = Boolean(
        active.rect.current.translated &&
          active.rect.current.translated.top > over.rect.top + over.rect.height / 2,
      );
      if (isBelow) {
        beforeTaskId = overTask.id;
        afterTaskId = column[overIndex + 1]?.id ?? null;
      } else {
        beforeTaskId = column[overIndex - 1]?.id ?? null;
        afterTaskId = overTask.id;
      }
    }

    const oldColumn = tasks.filter((t) => t.status === task.status);
    const newOrder = resultingOrder(oldColumn, task.id, beforeTaskId, afterTaskId);
    if (targetStatus === task.status && newOrder.join(',') === oldColumn.map((t) => t.id).join(',')) {
      return;
    }

    const previous = tasks;
    const positionMap = new Map(newOrder.map((id, idx) => [id, `opt${String(idx).padStart(4, '0')}`]));
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === task.id) return { ...t, status: targetStatus };
        if (t.status === targetStatus) return { ...t, position: positionMap.get(t.id) ?? t.position };
        return t;
      }),
    );
    setError('');

    try {
      await apiRequest(`/projects/${projectId}/tasks/${task.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ status: targetStatus, beforeTaskId, afterTaskId, version: task.version }),
      });
      await loadBoard();
    } catch (err) {
      setTasks(previous);
      flash(err instanceof ApiError ? err.message : 'Move failed and was rolled back');
    }
  }

  async function createTask(event: FormEvent) {
    event.preventDefault();
    if (!projectId || !addStatus || !newTitle.trim()) return;
    setError('');
    try {
      await apiRequest(`/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          status: addStatus,
          priority: newPriority,
          assigneeId: newAssigneeId || null,
        }),
      });
      setNewTitle('');
      setNewAssigneeId('');
      setAddStatus(null);
      await loadBoard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create task');
    }
  }

  function stopTyping() {
    if (!socket || !projectId || !typingActiveRef.current) return;
    socket.emit('typing:stop', { projectId });
    typingActiveRef.current = false;
    if (typingTimer.current) clearTimeout(typingTimer.current);
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault();
    const body = chatInput.trim();
    if ((!body && !pendingFile) || !socket || !projectId) return;
    setError('');
    stopTyping();

    if (pendingFile) {
      setUploadingFile(true);
      try {
        const form = new FormData();
        form.append('file', pendingFile);
        form.append('caption', body);
        const token = getAccessToken();
        const res = await fetch(`${API_ORIGIN}/api/v1/projects/${projectId}/chat/attachments`, {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(payload?.error?.message ?? 'Upload failed');
        }
        setChatInput('');
        setPendingFile(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed');
      } finally {
        setUploadingFile(false);
      }
      return;
    }

    socket.emit('chat:message', { projectId, body }, (res: AckResponse) => {
      if (res?.ok) setChatInput('');
      else setError(res?.message ?? 'Could not send message');
    });
  }

  function handleChatTyping(value: string) {
    setChatInput(value);
    if (!socket || !projectId) return;
    if (!typingActiveRef.current) {
      socket.emit('typing:start', { projectId });
      typingActiveRef.current = true;
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(stopTyping, 6000);
  }

  function submitEdit(messageId: string) {
    const body = editText.trim();
    if (!body || !socket || !projectId) return;
    socket.emit('chat:edit', { projectId, messageId, body }, (res: { ok: boolean; message?: string }) => {
      if (res?.ok) {
        setEditingMessageId(null);
        setEditText('');
      } else setError(res?.message ?? 'Could not edit message');
    });
  }

  function removeMessage(messageId: string) {
    if (!socket || !projectId) return;
    socket.emit('chat:delete', { projectId, messageId }, (res: { ok: boolean; message?: string }) => {
      if (!res?.ok) setError(res?.message ?? 'Could not delete message');
    });
    setActionMenuFor(null);
  }

  function reactToMessage(messageId: string, emoji: string) {
    if (!socket || !projectId) return;
    socket.emit('chat:react', { projectId, messageId, emoji }, (res: { ok: boolean; message?: string }) => {
      if (!res?.ok) setError(res?.message ?? 'Could not add reaction');
    });
    setActionMenuFor(null);
  }

  // Broadcast read receipts while the chat tab is visible (WhatsApp-style ✓✓).
  useEffect(() => {
    if (sideTab !== 'chat' || !socket || !projectId) return;
    const markRead = () => socket.emit('chat:read', { projectId });
    markRead();
    window.addEventListener('focus', markRead);
    const heartbeat = setInterval(markRead, 10_000);
    return () => {
      window.removeEventListener('focus', markRead);
      clearInterval(heartbeat);
    };
  }, [sideTab, socket, projectId, messages.length]);

  const typingText =
    typingUsers.length === 1
      ? `${typingUsers[0].name} is typing…`
      : typingUsers.length > 1
        ? `${typingUsers.map((u) => u.name.split(' ')[0]).join(', ')} are typing…`
        : '';

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        subtitle={project ? `${project.key} · ${project.name}` : 'Board'}
        backTo={project ? `/workspaces/${project.workspaceId}/projects` : '/'}
        backLabel="Projects"
        projectId={projectId}
      />

      <main className="mx-auto max-w-[1600px] px-6 py-6">
        {/* Project hero */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="rounded-lg brand-gradient px-2.5 py-1 text-xs font-extrabold tracking-wide text-white shadow-sm">
                {project?.key}
              </span>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                {project?.name ?? 'Loading…'}
              </h2>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {project?.description ?? ''} ·{' '}
              {project && <span className="font-semibold text-indigo-600">{project.role}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500 shadow-sm">
              {tasks.length} tasks
            </span>
            {projectId && (
              <Link to={`/projects/${projectId}/analytics`} className="btn-soft">
                <BarChart3 className="h-3.5 w-3.5 text-indigo-600" /> Analytics
              </Link>
            )}
            {projectId && (
              <button onClick={() => setAiOpen(true)} className="btn-soft border-purple-200 bg-purple-50/70 text-purple-700 hover:bg-purple-100">
                <Sparkles className="h-3.5 w-3.5" /> AI Assistant
              </button>
            )}
            <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="font-semibold text-emerald-700">{presence.length} online</span>
              <div className="flex -space-x-1.5">
                {presence.slice(0, 5).map((u) => (
                  <span
                    key={u.userId}
                    title={`${u.name} (online)`}
                    className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-indigo-500 to-violet-500 text-[9px] font-bold text-white"
                  >
                    {initials(u.name)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {(error || notice) && (
          <div
            className={`mb-4 rounded-lg border px-4 py-2.5 text-sm animate-fade-up ${
              error
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {error || notice}
          </div>
        )}

        {/* Filter toolbar */}
        <div className="surface mb-5 flex flex-wrap items-center gap-3 p-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks by title or ID…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100"
            />
          </div>
          <select
            value={filterAssignee}
            onChange={(e) => setFilterAssignee(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 outline-none focus:border-indigo-400"
          >
            <option value="">All assignees</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 outline-none focus:border-indigo-400"
          >
            <option value="">All priorities</option>
            {TaskPrioritySchema.options.map((p) => <option key={p}>{p}</option>)}
          </select>
          {(query || filterAssignee || filterPriority) && (
            <button
              onClick={() => { setQuery(''); setFilterAssignee(''); setFilterPriority(''); }}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Clear filters
            </button>
          )}
          {canEdit && (
            <button onClick={() => setAddStatus('TODO')} className="btn-primary py-2 text-xs">
              <Plus className="h-3.5 w-3.5" /> New task
            </button>
          )}
        </div>

        {/* Add task form */}
        {addStatus && canEdit && (
          <form
            key={addStatus}
            onSubmit={createTask}
            className="mb-5 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm animate-fade-up flex flex-wrap gap-3 items-end"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                New task in {STATUS_META[addStatus].label}
              </label>
              <input
                autoFocus
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="What needs to be done?"
                className="input-field py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Priority</label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                {TaskPrioritySchema.options.map((p) => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Assignee</label>
              <select
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs max-w-[160px]"
              >
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <button type="submit" className="btn-primary py-2 text-xs">Add task</button>
            <button type="button" onClick={() => setAddStatus(null)} className="btn-soft py-2">Cancel</button>
          </form>
        )}

        {/* Board + Collaboration panel */}
        <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
          <div>
            {loading ? (
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
                {TASK_STATUSES.map((s) => <div key={s} className="h-96 rounded-xl bg-slate-100 animate-pulse" />)}
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragEnd={(event) => void handleDragEnd(event)}
              >
                <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
                  {TASK_STATUSES.map((status) => (
                    <Column
                      key={status}
                      status={status}
                      tasks={visibleTasks.filter((t) => t.status === status)}
                      canEdit={canEdit}
                      onOpenTask={setEditingTask}
                      onAddClick={setAddStatus}
                    />
                  ))}
                </div>
                <DragOverlay>
                  {activeTask && (
                    <div className="rounded-xl border border-indigo-400 bg-white p-3.5 shadow-xl rotate-1">
                      <p className="text-[10px] font-mono font-semibold text-slate-400">TASK-{activeTask.number}</p>
                      <p className="text-sm font-semibold">{activeTask.title}</p>
                    </div>
                  )}
                </DragOverlay>
              </DndContext>
            )}
          </div>

          {/* Right collaboration sidebar */}
          <aside className="surface flex flex-col h-[640px] overflow-hidden">
            <div className="flex border-b border-slate-100 p-2 gap-1">
              <button
                onClick={() => setSideTab('chat')}
                className={`relative flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  sideTab === 'chat' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" /> Team chat
                {typingUsers.length > 0 && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Someone is typing" />
                )}
              </button>
              <button
                onClick={() => setSideTab('activity')}
                className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  sideTab === 'activity' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Activity className="h-3.5 w-3.5" /> Activity
              </button>
            </div>

            {sideTab === 'chat' ? (
              <>
                <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      #{project?.key.toLowerCase() ?? 'team'}-general
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {presence.length} online
                    </span>
                  </div>
                  <div className="h-4 mt-0.5 flex items-center">
                    {typingText ? (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 animate-fade-up">
                        <span className="flex gap-0.5">
                          <span className="typing-dot h-1 w-1 rounded-full bg-indigo-500" />
                          <span className="typing-dot h-1 w-1 rounded-full bg-indigo-500" />
                          <span className="typing-dot h-1 w-1 rounded-full bg-indigo-500" />
                        </span>
                        {typingText}
                      </div>
                    ) : (
                      <span className="text-[9px] text-slate-400">End-to-end live sync · read receipts</span>
                    )}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto scrollbar-thin px-3 py-3 space-y-3">
                  <div className="text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Today
                  </div>
                  {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-48 text-center">
                      <MessageSquare className="h-8 w-8 text-slate-300 mb-2" />
                      <p className="text-xs text-slate-400">No messages yet. Start the conversation!</p>
                    </div>
                  ) : (
                    messages.map((msg, index) => {
                      const mine = msg.author.id === myId;
                      const prev = messages[index - 1];
                      const grouped =
                        prev &&
                        prev.author.id === msg.author.id &&
                        new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
                      const isLastOwn =
                        mine && !messages.slice(index + 1).some((m) => m.author.id === myId);
                      const seenBy = isLastOwn
                        ? readReceipts
                            .filter(
                              (r) =>
                                r.userId !== myId &&
                                new Date(r.at).getTime() >= new Date(msg.createdAt).getTime() - 2000,
                            )
                            .map((r) => r.name.split(' ')[0])
                        : [];
                      return (
                        <div
                          key={msg.id}
                          className={`flex items-end gap-2 animate-fade-up ${mine ? 'flex-row-reverse' : ''} ${grouped ? '-mt-2' : ''}`}
                        >
                          {grouped ? (
                            <span className="w-6 shrink-0" />
                          ) : (
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                                mine
                                  ? 'bg-gradient-to-br from-indigo-500 to-violet-500 text-white'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {initials(msg.author.name)}
                            </span>
                          )}
                          <div className={`group/msg relative max-w-[78%] ${mine ? 'text-right' : ''}`}>
                            {!grouped && (
                              <div className="flex items-center gap-1.5 mb-0.5 text-[10px] text-slate-400">
                                <span className={`font-semibold ${mine ? 'text-indigo-700' : 'text-slate-600'}`}>
                                  {mine ? 'You' : msg.author.name}
                                </span>
                                <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                            )}

                            {msg.deletedAt ? (
                              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] italic text-slate-400">
                                🚫 This message was deleted
                              </div>
                            ) : editingMessageId === msg.id ? (
                              <div className="rounded-xl border border-indigo-200 bg-white p-2 text-left shadow-sm">
                                <input
                                  autoFocus
                                  value={editText}
                                  maxLength={2000}
                                  onChange={(e) => setEditText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') submitEdit(msg.id);
                                    if (e.key === 'Escape') setEditingMessageId(null);
                                  }}
                                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                                />
                                <div className="flex justify-end gap-1.5 mt-1.5">
                                  <button type="button" onClick={() => setEditingMessageId(null)} className="rounded px-2 py-1 text-[10px] text-slate-500 hover:bg-slate-100">Cancel</button>
                                  <button type="button" onClick={() => submitEdit(msg.id)} className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white"><Check className="h-3 w-3" /> Save</button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {(msg.body || msg.attachments?.length > 0) && (
                                  <div
                                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap text-left shadow-sm space-y-2 ${
                                      mine
                                        ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-br-sm'
                                        : 'bg-white border border-slate-200 text-slate-700 rounded-bl-sm'
                                    }`}
                                  >
                                    {msg.body && <p>{msg.body}</p>}
                                    {msg.editedAt && (
                                      <p className={`text-[9px] italic ${mine ? 'text-indigo-100' : 'text-slate-400'}`}>edited</p>
                                    )}
                                    {msg.attachments?.map((file) =>
                                      file.mimeType.startsWith('image/') ? (
                                        <button
                                          key={file.id}
                                          type="button"
                                          onClick={() => void downloadAuthenticatedFile(file.url, file.filename)}
                                          className="block overflow-hidden rounded-lg border border-white/30"
                                          title={`Download ${file.filename}`}
                                        >
                                          <img
                                            src={absoluteApiUrl(file.previewUrl ?? file.url)}
                                            alt={file.filename}
                                            className="max-h-44 max-w-[220px] object-cover"
                                          />
                                          <span className={`flex items-center gap-1 px-2 py-1 text-[10px] ${mine ? 'bg-black/20 text-white' : 'bg-slate-50 text-slate-500'}`}>
                                            <Download className="h-3 w-3" /> {file.filename}
                                          </span>
                                        </button>
                                      ) : (
                                        <button
                                          key={file.id}
                                          type="button"
                                          onClick={() => void downloadAuthenticatedFile(file.url, file.filename)}
                                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 w-full text-left transition ${
                                            mine ? 'border-white/30 bg-white/15 hover:bg-white/25' : 'border-slate-200 bg-slate-50 hover:bg-indigo-50'
                                          }`}
                                        >
                                          <FileText className="h-4 w-4 shrink-0" />
                                          <span className="min-w-0 flex-1">
                                            <span className="block truncate font-semibold">{file.filename}</span>
                                            <span className="text-[10px] opacity-70">{(file.sizeBytes / 1024).toFixed(1)} KB</span>
                                          </span>
                                          <Download className="h-3.5 w-3.5 shrink-0" />
                                        </button>
                                      ),
                                    )}
                                  </div>
                                )}

                                {/* Always-reachable action trigger (works on mouse & touch) */}
                                <button
                                  type="button"
                                  onClick={() => setActionMenuFor(actionMenuFor === msg.id ? null : msg.id)}
                                  className={`absolute -bottom-1 z-10 rounded-full border border-slate-200 bg-white p-1 text-slate-400 opacity-70 shadow-sm transition hover:opacity-100 hover:text-indigo-600 ${
                                    mine ? '-left-7' : '-right-7'
                                  }`}
                                  title="React, edit or delete"
                                  aria-label="Message actions"
                                >
                                  <Smile className="h-3.5 w-3.5" />
                                </button>

                                {/* WhatsApp-style hover bar with a hover bridge so it never flickers */}
                                <div
                                  className={`absolute -top-8 z-20 hidden group-hover/msg:flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1.5 pt-3 pb-1 shadow-md ${
                                    mine ? 'right-0' : 'left-0'
                                  }`}
                                >
                                  {['👍', '❤️', '😂', '🎉'].map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => reactToMessage(msg.id, emoji)}
                                      className="rounded px-1 py-0.5 text-xs hover:bg-slate-100"
                                      title={`React ${emoji}`}
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => setActionMenuFor(actionMenuFor === msg.id ? null : msg.id)}
                                    className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                                    title="More actions"
                                  >
                                    <Smile className="h-3.5 w-3.5" />
                                  </button>
                                  {mine && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => { setEditingMessageId(msg.id); setEditText(msg.body); setActionMenuFor(null); }}
                                        className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                                        title="Edit message"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeMessage(msg.id)}
                                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                        title="Delete message"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>

                                {/* Click-triggered action menu (author-only edit/delete) */}
                                {actionMenuFor === msg.id && (
                                  <div
                                    className={`absolute top-6 z-30 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl animate-fade-up ${
                                      mine ? 'right-0' : 'left-0'
                                    }`}
                                  >
                                    <div className="grid grid-cols-6 gap-0.5 pb-2 border-b border-slate-100">
                                      {QUICK_EMOJIS.map((emoji) => (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => reactToMessage(msg.id, emoji)}
                                          className="rounded-md p-1 text-base hover:bg-indigo-50"
                                          title={`React ${emoji}`}
                                        >
                                          {emoji}
                                        </button>
                                      ))}
                                    </div>
                                    {mine ? (
                                      <div className="pt-1 space-y-0.5">
                                        <button
                                          type="button"
                                          onClick={() => { setEditingMessageId(msg.id); setEditText(msg.body); setActionMenuFor(null); }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50"
                                        >
                                          <Pencil className="h-3.5 w-3.5 text-indigo-600" /> Edit message
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => removeMessage(msg.id)}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" /> Delete message
                                        </button>
                                      </div>
                                    ) : (
                                      <p className="pt-2 text-[10px] text-slate-400 text-center">React to this message</p>
                                    )}
                                  </div>
                                )}

                                {/* Reaction chips */}
                                {msg.reactions?.length > 0 && (
                                  <div className={`flex flex-wrap gap-1 mt-1 ${mine ? 'justify-end' : ''}`}>
                                    {msg.reactions.map((reaction) => {
                                      const reacted = reaction.users.some((u) => u.id === myId);
                                      return (
                                        <button
                                          key={reaction.emoji}
                                          type="button"
                                          onClick={() => reactToMessage(msg.id, reaction.emoji)}
                                          title={reaction.users.map((u) => u.name).join(', ')}
                                          className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                            reacted
                                              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                                              : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
                                          }`}
                                        >
                                          <span>{reaction.emoji}</span>
                                          <span>{reaction.users.length}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </>
                            )}
                            {seenBy.length > 0 && (
                              <p className="mt-0.5 text-[9px] font-semibold text-sky-600">
                                ✓✓ Seen by {seenBy.slice(0, 3).join(', ')}
                                {seenBy.length > 3 ? ` +${seenBy.length - 3}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Prominent typing indicator */}
                <div className="h-7 px-3 flex items-center gap-2 text-[11px] font-bold text-indigo-700 bg-indigo-50/70 border-t border-indigo-100">
                  {typingText ? (
                    <div className="flex items-center gap-2 animate-fade-up">
                      <div className="flex items-center gap-0.5">
                        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-600" />
                        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-600" />
                        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-600" />
                      </div>
                      <span>{typingText}</span>
                    </div>
                  ) : (
                    <span className="text-slate-400 text-[10px]">
                      {presence.length > 1 ? 'Messages sync live across everyone online' : 'Open a second window to see live sync & typing'}
                    </span>
                  )}
                </div>

                {canEdit ? (
                  <form onSubmit={sendChat} className="relative border-t border-slate-100 p-2.5 bg-white space-y-2">
                    {composerEmojiOpen && (
                      <div className="absolute bottom-14 left-11 z-30 grid w-48 grid-cols-6 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl animate-fade-up">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setChatInput((prev) => prev + emoji);
                              setComposerEmojiOpen(false);
                            }}
                            className="rounded-md p-1 text-base hover:bg-indigo-50"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                    {pendingFile && (
                      <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-2 animate-fade-up">
                        {pendingFile.type.startsWith('image/') ? (
                          <img
                            src={pendingPreviewUrl ?? ''}
                            alt={pendingFile.name}
                            className="h-10 w-10 rounded object-cover border border-white"
                          />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded bg-white text-indigo-600">
                            <FileText className="h-5 w-5" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold truncate text-slate-700">{pendingFile.name}</p>
                          <p className="text-[10px] text-slate-400">{(pendingFile.size / 1024).toFixed(1)} KB · add a caption below</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingFile(null)}
                          className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-500"
                          aria-label="Remove attachment"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    <div className="flex gap-2 items-center">
                      <label
                        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600"
                        title="Attach image or file"
                      >
                        <Plus className="h-5 w-5" />
                        <input
                          type="file"
                          accept="image/*,.pdf,.txt,.csv,.json,.zip"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) setPendingFile(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setComposerEmojiOpen((v) => !v)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600"
                        title="Insert emoji"
                      >
                        <Smile className="h-4 w-4" />
                      </button>
                      <input
                        value={chatInput}
                        maxLength={2000}
                        onChange={(e) => handleChatTyping(e.target.value)}
                        placeholder={pendingFile ? 'Add a caption…' : 'Write a message…'}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100"
                      />
                      <button
                        type="submit"
                        disabled={(!chatInput.trim() && !pendingFile) || uploadingFile}
                        className="rounded-lg brand-gradient p-2.5 text-white shadow-sm transition hover:brightness-110 disabled:opacity-40"
                        aria-label="Send message"
                      >
                        {uploadingFile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="border-t border-slate-100 p-3 text-xs text-slate-400 bg-white">
                    Viewers can read chat but cannot post.
                  </p>
                )}
              </>
            ) : (
              <div className="flex-1 overflow-y-auto scrollbar-thin p-3">
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-10">No activity yet.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {activities.map((entry) => {
                      const style = ACTIVITY_STYLE[entry.action] ?? ACTIVITY_STYLE.UPDATED;
                      const title =
                        typeof entry.metadata === 'object' && entry.metadata !== null && 'title' in entry.metadata
                          ? String((entry.metadata as { title: unknown }).title)
                          : '';
                      return (
                        <li key={entry.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-xs animate-fade-up">
                          <div className="flex items-start gap-2">
                            <span className={`badge shrink-0 ${style.color}`}>{style.label}</span>
                            <div className="min-w-0 flex-1">
                              <p className="text-slate-700">
                                <strong>{entry.actor.name}</strong>{' '}
                                {title ? <span className="text-slate-500">{title}</span> : ''}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                {new Date(entry.createdAt).toLocaleTimeString()}
                              </p>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>

      {aiOpen && projectId && project && (
        <AIAssistantModal
          projectId={projectId}
          projectKey={project.key}
          taskCount={tasks.length}
          onlineCount={presence.length}
          sampleTaskNumber={tasks[0]?.number}
          onClose={() => setAiOpen(false)}
          onProjectMutated={() => void loadBoard()}
        />
      )}

      {editingTask && project && (
        <TaskModal
          task={editingTask}
          projectId={project.id}
          projectKey={project.key}
          canEdit={canEdit}
          members={members}
          onClose={() => setEditingTask(null)}
          onSaved={(updated) => {
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            setEditingTask(null);
          }}
          onDeleted={(id) => {
            setTasks((prev) => prev.filter((t) => t.id !== id));
            setEditingTask(null);
          }}
        />
      )}
    </div>
  );
}
