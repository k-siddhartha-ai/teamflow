import type { Server } from 'socket.io';

let io: Server | null = null;

export const roomForProject = (projectId: string) => `project:${projectId}`;
export const roomForUser = (userId: string) => `user:${userId}`;

export function setIo(server: Server | null) {
  io = server;
}

/**
 * Serverless-friendly realtime relay.
 * - Local dev / tests: Socket.IO rooms when an io server is attached.
 * - Vercel Functions: Supabase Realtime Broadcast REST API (no persistent socket needed).
 */
function relay(topic: string, event: string, payload: unknown): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Promise.resolve();
  return fetch(`${url.replace(/\/$/, '')}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ messages: [{ topic, event, payload, private: false }] }),
  })
    .then(() => undefined)
    .catch(() => undefined);
}

export function emitToProject<T>(projectId: string, event: string, payload: T): Promise<void> {
  io?.to(roomForProject(projectId)).emit(event, payload);
  return relay(roomForProject(projectId), event, payload);
}

export function emitToUser<T>(userId: string, event: string, payload: T): Promise<void> {
  io?.to(roomForUser(userId)).emit(event, payload);
  return relay(roomForUser(userId), event, payload);
}
