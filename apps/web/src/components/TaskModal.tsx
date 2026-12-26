import { useEffect, useState, type FormEvent } from 'react';
import {
  TaskPrioritySchema,
  type AttachmentDto,
  type AiMeta,
  type AiTaskDescription,
  type CommentDto,
  type TaskDto,
  type TaskPriority,
  type WorkspaceRole,
} from '@teamflow/shared';
import { CheckCircle2, Download, FileText, Paperclip, Send, Sparkles, Trash2, X } from 'lucide-react';
import { ApiError, apiRequest, downloadAuthenticatedFile, uploadFile } from '../lib/api';

interface MemberDto {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}

interface TaskModalProps {
  task: TaskDto;
  projectId: string;
  projectKey: string;
  canEdit: boolean;
  members: MemberDto[];
  onClose: () => void;
  onSaved: (task: TaskDto) => void;
  onDeleted: (taskId: string) => void;
}

export default function TaskModal({
  task,
  projectId,
  projectKey,
  canEdit,
  members,
  onClose,
  onSaved,
  onDeleted,
}: TaskModalProps) {
  const [tab, setTab] = useState<'details' | 'comments' | 'files'>('details');
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? '');
  const [storyPoints, setStoryPoints] = useState(task.storyPoints?.toString() ?? '');
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aiResult, setAiResult] = useState<AiTaskDescription | null>(null);
  const [aiMeta, setAiMeta] = useState<AiMeta | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [shared, setShared] = useState(false);

  useEffect(() => {
    Promise.all([
      apiRequest<{ data: CommentDto[] }>(`/projects/${projectId}/tasks/${task.id}/comments`),
      apiRequest<{ data: AttachmentDto[] }>(`/projects/${projectId}/tasks/${task.id}/attachments`),
    ])
      .then(([commentsRes, attachmentsRes]) => {
        setComments(commentsRes.data);
        setAttachments(attachmentsRes.data);
      })
      .catch(() => {});
  }, [projectId, task.id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const updated = await apiRequest<TaskDto>(`/projects/${projectId}/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description: description || null,
          priority,
          assigneeId: assigneeId || null,
          storyPoints: storyPoints === '' ? null : Number(storyPoints),
          version: task.version,
        }),
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save task');
    } finally {
      setBusy(false);
    }
  }

  async function generateAiDescription() {
    setAiError('');
    setAiBusy(true);
    try {
      const res = await apiRequest<{ data: AiTaskDescription; meta: AiMeta }>(
        `/projects/${projectId}/ai/task-description`,
        {
          method: 'POST',
          body: JSON.stringify({ title, context: description || undefined }),
        },
      );
      setAiResult(res.data);
      setAiMeta(res.meta);
      setDescription(res.data.description);
      if (res.data.estimatedPoints !== undefined) setStoryPoints(String(res.data.estimatedPoints));
    } catch (err) {
      setAiError(err instanceof ApiError ? err.message : 'AI generation failed');
    } finally {
      setAiBusy(false);
    }
  }

  async function shareTaskBrief() {
    setAiError('');
    try {
      const brief = `${projectKey}-${task.number}: ${title}${description ? `\n${description}` : ''}`;
      await apiRequest(`/projects/${projectId}/ai/share`, {
        method: 'POST',
        body: JSON.stringify({ text: brief }),
      });
      setShared(true);
      setTimeout(() => setShared(false), 3000);
    } catch (err) {
      setAiError(err instanceof ApiError ? err.message : 'Could not share brief');
    }
  }

  async function remove() {
    setError('');
    setBusy(true);
    try {
      await apiRequest<void>(`/projects/${projectId}/tasks/${task.id}`, { method: 'DELETE' });
      onDeleted(task.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete task');
    } finally {
      setBusy(false);
    }
  }

  async function postComment(event: FormEvent) {
    event.preventDefault();
    if (!commentBody.trim()) return;
    setError('');
    try {
      const created = await apiRequest<CommentDto>(`/projects/${projectId}/tasks/${task.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      setComments((prev) => [...prev, created]);
      setCommentBody('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post comment');
    }
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const created = await uploadFile<AttachmentDto>(
        `/projects/${projectId}/tasks/${task.id}/attachments`,
        file,
      );
      setAttachments((prev) => [...prev, created]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function removeAttachment(attachment: AttachmentDto) {
    setError('');
    try {
      await apiRequest<void>(`/projects/${projectId}/attachments/${attachment.id}`, { method: 'DELETE' });
      setAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete attachment');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-slate-100">
          <div>
            <p className="text-xs font-mono text-slate-400">{projectKey}-{task.number}</p>
            <h3 className="text-lg font-bold leading-snug">{task.title}</h3>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-1 px-5 pt-3">
          {(
            [
              { id: 'details', label: 'Details' },
              { id: 'comments', label: `Comments (${comments.length})` },
              { id: 'files', label: `Files (${attachments.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                tab === item.id ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {tab === 'details' && (
            <form onSubmit={save} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
                <input
                  required
                  disabled={!canEdit}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add details, acceptance criteria, links…"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>

              {/* Per-task AI Description Studio */}
              {canEdit && (
                <div className="rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-violet-50/50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                      <Sparkles className="h-3.5 w-3.5" /> AI Description Studio
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void generateAiDescription()}
                        disabled={aiBusy || title.trim().length < 2}
                        className="btn-primary py-1.5 px-3 text-[11px]"
                      >
                        {aiBusy ? 'Generating…' : '✨ Write for this task'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void shareTaskBrief()}
                        className="btn-soft py-1.5 px-2.5 text-[11px]"
                      >
                        {shared ? <><CheckCircle2 className="h-3 w-3 text-emerald-600" /> Shared</> : 'Share to chat'}
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] text-indigo-700/70">
                    Generates a unique, task-specific description & acceptance criteria from the title above.
                  </p>
                  {aiError && <p className="text-[11px] text-rose-600">{aiError}</p>}
                  {aiResult && (
                    <div className="space-y-2 pt-1 animate-fade-up">
                      <div className="flex flex-wrap gap-1.5">
                        {aiResult.acceptanceCriteria.map((item) => (
                          <span key={item} className="rounded-md bg-white/90 border border-indigo-100 px-2 py-1 text-[10px] text-slate-600">
                            ✓ {item}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-indigo-700">
                        <span>Suggested: <strong>{aiResult.suggestedPriority}</strong> · <strong>{aiResult.estimatedPoints} pts</strong></span>
                        <button
                          type="button"
                          onClick={() => { setPriority(aiResult.suggestedPriority); setStoryPoints(String(aiResult.estimatedPoints)); }}
                          className="font-bold underline hover:text-indigo-900"
                        >
                          Apply
                        </button>
                        {aiMeta && <span className="ml-auto text-slate-400">{aiMeta.provider} · {aiMeta.durationMs}ms</span>}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
                  <select
                    disabled={!canEdit}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm disabled:bg-slate-50"
                  >
                    {TaskPrioritySchema.options.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Assignee</label>
                  <select
                    disabled={!canEdit}
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Points</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={!canEdit}
                    value={storyPoints}
                    onChange={(e) => setStoryPoints(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm disabled:bg-slate-50"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => void remove()}
                    disabled={busy}
                    className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                ) : <span className="text-xs text-slate-400">Read-only (Viewer)</span>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  {canEdit && (
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      {busy ? 'Saving…' : 'Save changes'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {tab === 'comments' && (
            <div className="space-y-4">
              <div className="space-y-3">
                {comments.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">No comments yet.</p>
                ) : (
                  comments.map((comment) => (
                    <div key={comment.id} className="rounded-lg bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-slate-700">{comment.author.name}</span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(comment.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-600 whitespace-pre-wrap break-words">{comment.body}</p>
                    </div>
                  ))
                )}
              </div>
              {canEdit ? (
                <form onSubmit={postComment} className="border-t border-slate-100 pt-3">
                  <label className="block text-xs text-slate-500 mb-1">
                    Add a comment · use <code className="font-mono text-brand-600">@sam</code> to mention a teammate
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Write a comment…"
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!commentBody.trim()}
                      className="rounded-lg bg-brand-600 p-2.5 text-white hover:bg-brand-700 disabled:opacity-50"
                      aria-label="Post comment"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-400 border-t border-slate-100 pt-3">
                  Viewers can read comments but cannot post.
                </p>
              )}
            </div>
          )}

          {tab === 'files' && (
            <div className="space-y-4">
              <div className="space-y-2">
                {attachments.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">No files attached yet.</p>
                ) : (
                  attachments.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-4 w-4 text-brand-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{file.filename}</p>
                          <p className="text-[10px] text-slate-400">
                            {(file.sizeBytes / 1024).toFixed(1)} KB · {file.uploader.name}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => void downloadAuthenticatedFile(file.url, file.filename)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                          title="Download"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        {canEdit && (
                          <button
                            onClick={() => void removeAttachment(file)}
                            className="rounded p-1.5 text-rose-500 hover:bg-rose-50"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
              {canEdit && (
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-4 text-xs font-medium text-slate-600 hover:border-brand-400 hover:text-brand-700 cursor-pointer">
                  <Paperclip className="h-4 w-4" />
                  {uploading ? 'Uploading…' : 'Attach a file (max 10 MB)'}
                  <input
                    type="file"
                    accept="image/*,.pdf,.txt,.csv,.json,.zip"
                    onChange={(e) => void handleFile(e)}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
