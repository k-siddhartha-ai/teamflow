import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import AISettingsModal from './AISettingsModal';
import { API_ORIGIN, ApiError, absoluteApiUrl, apiRequest, downloadAuthenticatedFile, getAccessToken } from '../lib/api';

interface CopilotMessage {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  toolUsed: string | null;
  provider?: string;
  image?: { id: string; prompt: string; previewUrl: string; provider: string } | null;
  document?: { id: string; filename: string } | null;
  generatedDocument?: { id: string; title: string; format: string; filename: string; previewUrl: string; provider: string } | null;
  createdAt?: string;
  streaming?: boolean;
}

interface AttachedDocument {
  id: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
}

interface Props {
  projectId: string;
  projectKey: string;
  taskCount: number;
  onlineCount: number;
  sampleTaskNumber?: number;
  onClose: () => void;
  onProjectMutated?: () => void;
}

const SUGGESTIONS = [
  'Summarize this sprint',
  'Who is the father of computer?',
  'Explain React hooks',
  'Generate a thumbnail for a coding tutorial',
  'Generate a PDF about JWT security best practices',
  'Generate a Word document about Artificial Intelligence',
  'Generate a 4 slides PPT about software engineering',
  'Create a task called "Add offline sync"',
];

function FormattedText({ text }: { text: string }) {
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      {text.split('\n').map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={i} className={line.startsWith('•') || line.startsWith('-') ? 'pl-2' : ''}>
            {parts.map((part, j) =>
              part.startsWith('**') && part.endsWith('**') ? (
                <strong key={j} className="font-bold">{part.slice(2, -2)}</strong>
              ) : (
                <span key={j}>{part}</span>
              ),
            )}
          </p>
        );
      })}
    </div>
  );
}

export default function AIAssistantModal({
  projectId,
  projectKey,
  taskCount,
  onlineCount,
  sampleTaskNumber,
  onClose,
  onProjectMutated,
}: Props) {
  const { socket } = useSocket();
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attachedDoc, setAttachedDoc] = useState<AttachedDocument | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: CopilotMessage[] }>(`/projects/${projectId}/ai/conversation`);
      setMessages(res.data);
    } catch {
      // History is optional; live chat still works.
    }
  }, [projectId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!socket) return;
    const onStart = ({ requestId: rid }: { requestId: string }) => {
      setRequestId(rid);
      setThinking(true);
      setStreaming(true);
    };
    const onThinking = () => setThinking(true);
    const onChunk = ({ requestId: rid, text }: { requestId: string; text: string }) => {
      if (rid !== requestId && requestId !== null) return;
      setThinking(false);
      // Only append to the active streaming bubble. Never create a new bubble from a
      // late chunk — ai:done carries the authoritative full answer.
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.streaming) return [...prev.slice(0, -1), { ...last, content: last.content + text }];
        return prev;
      });
    };
    const onDone = (payload: {
      requestId: string;
      message: CopilotMessage;
      toolUsed: string | null;
      provider?: string;
    }) => {
      setThinking(false);
      setStreaming(false);
      sendingRef.current = false;
      setRequestId(null);
      setMessages((prev) => {
        // Idempotent: a broadcast plus a REST ack must never append the same answer twice.
        if (prev.some((m) => m.id === payload.message.id)) return prev;
        const last = prev[prev.length - 1];
        if (last?.streaming) {
          return [
            ...prev.slice(0, -1),
            { ...payload.message, content: last.content || payload.message.content, provider: payload.provider, streaming: false },
          ];
        }
        return [...prev, { ...payload.message, streaming: false }];
      });
      if (payload.toolUsed && ['create_task', 'apply_workload_suggestion', 'send_to_chat'].includes(payload.toolUsed)) {
        onProjectMutated?.();
      }
    };
    const onError = ({ message: msg }: { message: string }) => {
      setError(msg);
      setThinking(false);
      setStreaming(false);
      sendingRef.current = false;
      setRequestId(null);
      setMessages((prev) => prev.filter((m) => !m.streaming));
    };

    socket.on('ai:start', onStart);
    socket.on('ai:thinking', onThinking);
    socket.on('ai:chunk', onChunk);
    socket.on('ai:done', onDone);
    socket.on('ai:error', onError);
    return () => {
      socket.off('ai:start', onStart);
      socket.off('ai:thinking', onThinking);
      socket.off('ai:chunk', onChunk);
      socket.off('ai:done', onDone);
      socket.off('ai:error', onError);
    };
  }, [socket, requestId, onProjectMutated]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  async function uploadDocument(file: File) {
    setError('');
    setUploadingDoc(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const token = getAccessToken();
      const res = await fetch(`${API_ORIGIN}/api/v1/projects/${projectId}/ai/documents`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? 'Document upload failed');
      }
      const doc = (await res.json()) as AttachedDocument;
      setAttachedDoc(doc);
      if (!input.trim()) setInput('Explain this document');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploadingDoc(false);
    }
  }

  function sendPrompt(raw: string) {
    const prompt = raw.trim() || (attachedDoc ? 'Explain this document' : '');
    if (!prompt || !socket || streaming || sendingRef.current) return;
    sendingRef.current = true;
    const doc = attachedDoc;
    setError('');
    setInput('');
    setAttachedDoc(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'USER',
        content: prompt,
        toolUsed: null,
        document: doc ? { id: doc.id, filename: doc.filename } : null,
      },
      { id: `a-${Date.now()}`, role: 'ASSISTANT', content: '', toolUsed: null, streaming: true },
    ]);
    socket.emit(
      'ai:ask',
      { projectId, prompt, ...(doc ? { documentId: doc.id } : {}) },
      (res: { ok: boolean; message?: string }) => {
        if (res && !res.ok) {
          setError(res.message ?? 'AI request failed');
          setStreaming(false);
          sendingRef.current = false;
          setThinking(false);
          setMessages((prev) => prev.filter((m) => !m.streaming));
        }
      },
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    sendPrompt(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendPrompt(input);
    }
  }

  function stopGeneration() {
    if (requestId) socket?.emit('ai:stop', { requestId });
    setStreaming(false);
    sendingRef.current = false;
    setThinking(false);
    setRequestId(null);
    setMessages((prev) => prev.map((m) => (m.streaming && m.content ? { ...m, streaming: false } : m)).filter((m) => m.content));
  }

  async function clearHistory() {
    if (streaming) stopGeneration();
    try {
      await apiRequest(`/projects/${projectId}/ai/conversation`, { method: 'DELETE' });
      setMessages([]);
    } catch {
      // ignore
    }
  }

  async function shareMessage(message: CopilotMessage) {
    setError('');
    try {
      await apiRequest(`/projects/${projectId}/ai/share`, {
        method: 'POST',
        body: JSON.stringify({
          text: message.content
            .replace(/\*\*/g, '')
            .split('\n')
            .filter((line) => !/^\s*Suggested\s*:/i.test(line))
            .join('\n'),
        }),
      });
      setSharedId(message.id);
      setTimeout(() => setSharedId(null), 3000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not share to chat');
    }
  }

  const suggestions = SUGGESTIONS.map((s) =>
    s.includes('description for a task') && sampleTaskNumber
      ? `Write a description for TASK-${sampleTaskNumber}`
      : s,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="w-full max-w-2xl h-[82vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 via-violet-50/60 to-white">
          <div className="flex items-center gap-3">
            <div className="brand-gradient rounded-xl p-2.5 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">TeamFlow AI Copilot</h3>
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live AI · {taskCount} tasks · {onlineCount} online · streaming
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-indigo-600"
              title="Connect live AI / Search API keys"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              onClick={() => void clearHistory()}
              className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-rose-500"
              title="Clear conversation"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-5 space-y-4 bg-slate-50/40">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
              <div className="brand-gradient rounded-2xl p-4 text-white shadow-lg mb-4">
                <Sparkles className="h-7 w-7" />
              </div>
              <h4 className="text-lg font-extrabold">Ask anything about {projectKey}</h4>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Ask me anything — general questions, coding concepts, your live project, document explanations (upload with <strong>+</strong>), or generate images. Responses stream in real time.
              </p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full text-left">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => sendPrompt(s)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 transition"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={`flex items-start gap-2.5 animate-fade-up ${message.role === 'USER' ? 'flex-row-reverse' : ''}`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${
                    message.role === 'USER'
                      ? 'bg-slate-200 text-slate-700'
                      : 'brand-gradient text-white shadow-sm'
                  }`}
                >
                  {message.role === 'USER' ? 'YOU' : <Sparkles className="h-3.5 w-3.5" />}
                </span>
                <div className={`max-w-[82%] ${message.role === 'USER' ? 'text-right' : ''}`}>
                  <div className={`rounded-2xl px-4 py-3 text-left shadow-sm ${
                    message.role === 'USER'
                      ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-tr-sm'
                      : 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm'
                  }`}>
                    {message.role === 'USER' ? (
                      <>
                        {message.document && (
                          <span className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-white/20 px-2 py-1 text-[10px] font-semibold">
                            <FileText className="h-3 w-3" /> {message.document.filename}
                          </span>
                        )}
                        <p className="text-xs leading-relaxed">{message.content}</p>
                      </>
                    ) : (
                      <>
                        <FormattedText text={message.content} />
                        {message.streaming && (
                          <span className="inline-block ml-0.5 h-3 w-1.5 bg-indigo-500 animate-pulse align-middle" />
                        )}
                        {message.generatedDocument && (
                          <div className="mt-3 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm">
                              <FileText className="h-5 w-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold truncate text-slate-800">{message.generatedDocument.title}</p>
                              <p className="text-[10px] text-slate-500">
                                {message.generatedDocument.format.toUpperCase()} · {message.generatedDocument.provider}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadAuthenticatedFile(
                                  message.generatedDocument!.previewUrl,
                                  message.generatedDocument!.filename,
                                )
                              }
                              className="flex items-center gap-1 rounded-lg btn-primary px-2.5 py-1.5 text-[10px]"
                            >
                              <Download className="h-3 w-3" /> Download
                            </button>
                          </div>
                        )}
                        {message.image && (
                          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                            <img
                              src={absoluteApiUrl(message.image.previewUrl)}
                              alt={message.image.prompt}
                              className="w-full max-h-72 object-contain"
                            />
                            <div className="flex items-center justify-between px-3 py-2 text-[10px] text-slate-500">
                              <span className="truncate pr-2">{message.image.provider} · {message.image.prompt.slice(0, 60)}</span>
                              <button
                                type="button"
                                onClick={() => void downloadAuthenticatedFile(message.image!.previewUrl, `${message.image!.prompt.slice(0, 30)}.svg`)}
                                className="flex items-center gap-1 font-semibold text-indigo-600 hover:underline shrink-0"
                              >
                                <Download className="h-3 w-3" /> Download
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {message.role === 'ASSISTANT' && !message.streaming && message.content && (
                    <div className="flex items-center gap-2 mt-1.5">
                      {message.toolUsed && (
                        <span className="badge bg-indigo-50 text-indigo-700">
                          <Zap className="h-2.5 w-2.5" /> {message.toolUsed.replace(/_/g, ' ')}
                        </span>
                      )}
                      {message.provider && (
                        <span className="badge bg-slate-100 text-slate-500">{message.provider}</span>
                      )}
                      <button
                        onClick={() => {
                          void navigator.clipboard?.writeText(message.content);
                          setCopiedId(message.id);
                          setTimeout(() => setCopiedId(null), 2000);
                        }}
                        className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-indigo-600"
                      >
                        {copiedId === message.id ? <CheckCircle2 className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedId === message.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        onClick={() => void shareMessage(message)}
                        className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-indigo-600"
                      >
                        {sharedId === message.id ? <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : <Send className="h-3 w-3" />}
                        {sharedId === message.id ? 'Sent to chat' : 'Send to team chat'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {thinking && (
            <div className="flex items-center gap-2 text-[11px] font-semibold text-indigo-600 animate-fade-up pl-9">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> TeamFlow AI is analyzing live project data…
            </div>
          )}
          <div ref={endRef} />
        </div>

        {error && (
          <div className="px-5 py-2 bg-rose-50 border-t border-rose-100 text-xs text-rose-700">{error}</div>
        )}

        {/* Quick suggestion bar (visible during conversation too) */}
        {messages.length > 0 && !streaming && (
          <div className="flex gap-1.5 overflow-x-auto scrollbar-thin px-5 py-2 border-t border-slate-100 bg-white">
            {[suggestions[0], suggestions[1], suggestions[3], suggestions[4], suggestions[5]].map((s) => (
              <button
                key={s}
                onClick={() => sendPrompt(s)}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-500 hover:border-indigo-300 hover:text-indigo-700"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSubmit} className="border-t border-slate-100 p-3 bg-white space-y-2">
          {attachedDoc && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 animate-fade-up">
              <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold truncate text-slate-700">{attachedDoc.filename}</p>
                <p className="text-[10px] text-slate-400">{(attachedDoc.sizeBytes / 1024).toFixed(1)} KB · ready for analysis</p>
              </div>
              <button
                type="button"
                onClick={() => setAttachedDoc(null)}
                className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-500"
                aria-label="Remove document"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <label
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-600"
              title="Upload a document to explain (PDF, TXT, MD, CSV, JSON, image)"
            >
              {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,.html,.xml,.yaml,.yml,image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadDocument(file);
                  e.target.value = '';
                }}
              />
            </label>
            <textarea
              rows={1}
              value={input}
              disabled={streaming}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                attachedDoc
                  ? 'Ask anything about this document… (Enter to send)'
                  : 'Ask anything, upload a document, or request an image… (Enter to send)'
              }
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-relaxed outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100 disabled:opacity-60 max-h-28"
            />
            {streaming ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="rounded-xl bg-slate-800 p-2.5 text-white hover:bg-slate-900"
                title="Stop generating"
              >
                <Square className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && !attachedDoc}
                className="brand-gradient rounded-xl p-2.5 text-white shadow-sm transition hover:brightness-110 disabled:opacity-40"
                aria-label="Send prompt"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>
      </div>
      {settingsOpen && (
        <AISettingsModal onClose={() => setSettingsOpen(false)} onSaved={() => void loadHistory()} />
      )}
    </div>
  );
}
