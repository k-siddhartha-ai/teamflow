import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { apiRequest } from './api';

export interface RealtimeClient {
  connected: boolean;
  on(event: string, cb: (...args: any[]) => void): void;
  off(event: string, cb: (...args: any[]) => void): void;
  emit(event: string, payload?: any, ack?: (res: any) => void): void;
  disconnect(): void;
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const cloudRealtimeEnabled = Boolean(url && key);
const supabase = cloudRealtimeEnabled ? createClient(url!, key!) : null;

type Listener = (...args: any[]) => void;

/**
 * Drop-in Socket.IO-compatible client backed by Supabase Realtime + REST endpoints.
 * Lets the entire UI run on Vercel with no persistent Node server or local PC.
 */
export class SupabaseRealtimeClient implements RealtimeClient {
  connected = false;
  private listeners = new Map<string, Set<Listener>>();
  private channels = new Map<string, RealtimeChannel>();
  private projectId: string | null = null;
  private userId: string;
  private user: { id: string; name: string; email: string };

  constructor(user: { id: string; name: string; email: string }) {
    this.userId = user.id;
    this.user = user;
    void this.subscribeUserChannel();
  }

  private dispatch(event: string, ...args: any[]) {
    this.listeners.get(event)?.forEach((cb) => cb(...args));
  }

  on(event: string, cb: Listener) {
    const set = this.listeners.get(event) ?? new Set();
    set.add(cb);
    this.listeners.set(event, set);
  }

  off(event: string, cb: Listener) {
    this.listeners.get(event)?.delete(cb);
  }

  private async subscribeUserChannel() {
    if (!supabase) return;
    const channel = supabase.channel(`user:${this.userId}`, {
      config: { broadcast: { self: false } },
    });
    channel.on('broadcast', { event: '*' }, ({ event, payload }) => this.dispatch(event, payload));
    this.channels.set(`user:${this.userId}`, channel);
    await channel.subscribe((status) => {
      this.connected = status === 'SUBSCRIBED';
      if (status === 'SUBSCRIBED') this.dispatch('connect');
      else this.dispatch('disconnect');
    });
  }

  private async subscribeProjectChannel(projectId: string) {
    if (!supabase || this.projectId === projectId) return;
    if (this.projectId) await supabase.removeChannel(this.channels.get(`project:${this.projectId}`)!);
    this.projectId = projectId;
    const channel = supabase.channel(`project:${projectId}`, {
      config: { broadcast: { self: false }, presence: { key: this.userId } },
    });
    channel
      .on('broadcast', { event: '*' }, ({ event, payload }) => this.dispatch(event, payload))
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        // Supabase keeps one entry per connection/tab; deduplicate by userId
        // so two online people show exactly two avatars, not duplicates.
        const unique = new Map<string, { userId: string; name: string; email: string }>();
        for (const entries of Object.values(state)) {
          for (const p of entries as any[]) {
            if (p?.userId && !unique.has(p.userId)) {
              unique.set(p.userId, { userId: p.userId, name: p.name, email: p.email });
            }
          }
        }
        this.dispatch('presence:update', { users: [...unique.values()] });
      });
    this.channels.set(`project:${projectId}`, channel);
    await channel.subscribe(async (status) => {
      if (status !== 'SUBSCRIBED') return;
      this.connected = true;
      this.dispatch('connect');
      await channel.track({ userId: this.user.id, name: this.user.name, email: this.user.email });
      // Authoritative snapshot on join/reconnect (replaces socket 'chat:sync').
      try {
        const history = await apiRequest<{ data: any[] }>(`/projects/${projectId}/messages`);
        this.dispatch('chat:sync', history.data ?? history);
      } catch {
        /* ignore */
      }
    });
  }

  private broadcastLocally(projectId: string, event: string, payload: any) {
    const channel = this.channels.get(`project:${projectId}`);
    if (channel) void channel.send({ type: 'broadcast', event, payload });
  }

  emit(event: string, payload: any = {}, ack?: (res: any) => void) {
    const projectId = payload?.projectId as string | undefined;
    const safeAck = (res: any) => ack?.(res);

    void (async () => {
      try {
        switch (event) {
          case 'project:join': {
            if (!projectId) return safeAck({ ok: false, message: 'Missing projectId' });
            await this.subscribeProjectChannel(projectId);
            return safeAck({ ok: true });
          }
          case 'chat:message': {
            if (!projectId) return safeAck({ ok: false, message: 'Missing projectId' });
            const message = await apiRequest<any>(`/projects/${projectId}/messages`, {
              method: 'POST',
              body: JSON.stringify({ body: payload.body }),
            });
            return safeAck({ ok: true, message });
          }
          case 'chat:edit': {
            const res = await apiRequest<any>(`/projects/${projectId}/messages/${payload.messageId}`, {
              method: 'PATCH',
              body: JSON.stringify({ body: payload.body }),
            });
            return safeAck({ ok: true, message: res });
          }
          case 'chat:delete': {
            await apiRequest(`/projects/${projectId}/messages/${payload.messageId}`, { method: 'DELETE' });
            return safeAck({ ok: true });
          }
          case 'chat:react': {
            const res = await apiRequest<any>(`/projects/${projectId}/messages/${payload.messageId}/react`, {
              method: 'POST',
              body: JSON.stringify({ emoji: payload.emoji }),
            });
            return safeAck({ ok: true, message: res });
          }
          case 'chat:read': {
            await apiRequest(`/projects/${projectId}/chat/read`, { method: 'POST' });
            return safeAck({ ok: true });
          }
          case 'typing:start':
          case 'typing:stop': {
            await apiRequest(`/projects/${projectId}/typing`, {
              method: 'POST',
              body: JSON.stringify({ typing: event === 'typing:start' }),
            });
            return safeAck({ ok: true });
          }
          case 'presence:update': {
            this.dispatch('presence:update', payload);
            return safeAck({ ok: true });
          }
          case 'ai:ask': {
            const res = await apiRequest<any>(`/projects/${projectId}/ai/chat`, {
              method: 'POST',
              body: JSON.stringify({ projectId, prompt: payload.prompt ?? payload.text, documentId: payload.documentId }),
            });
            // ai:done is already broadcast to all subscribers (including this client)
            // via Supabase Realtime — dispatching it again here would duplicate every answer.
            return safeAck({ ok: true, requestId: res.requestId });
          }
          case 'ai:stop':
            return safeAck({ ok: true });
          default:
            if (projectId) this.broadcastLocally(projectId, event, payload);
            return safeAck({ ok: true });
        }
      } catch (err: any) {
        if (event === 'ai:ask') this.dispatch('ai:error', { code: 'ERROR', message: err?.message ?? 'AI failed' });
        return safeAck({ ok: false, code: err?.code ?? 'ERROR', message: err?.message ?? 'Request failed' });
      }
    })();
  }

  disconnect() {
    this.listeners.clear();
    for (const ch of this.channels.values()) void supabase?.removeChannel(ch);
    this.channels.clear();
    this.projectId = null;
    this.connected = false;
  }
}
