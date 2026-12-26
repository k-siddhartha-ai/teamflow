import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { hasRole } from '@teamflow/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { prisma } from '../db/prisma';
import { setActiveSocketsProvider } from '../middleware/metrics';
import { resolveProjectRole } from '../middleware/rbac';
import {
  chatDeleteSchema,
  chatEditSchema,
  chatMessageSchema,
  chatReactSchema,
  createProjectMessage,
  listProjectMessages,
  deleteChatMessage,
  editChatMessage,
  toggleChatReaction,
} from '../modules/chat/chat.service';
import { copilotAskSchema, formatAppError, handleCopilotAsk } from '../modules/ai/copilot.service';
import { verifyAccessToken } from '../utils/tokens';
import { emitToProject, roomForProject, roomForUser, setIo } from './events';

interface PresenceUser {
  id: string;
  name: string;
  email: string;
}

interface SocketState {
  user: PresenceUser;
  rooms: Set<string>;
}

// projectId -> socketId -> user (presence is ephemeral, not persisted)
const presence = new Map<string, Map<string, PresenceUser>>();

function broadcastPresence(projectId: string) {
  const unique = new Map<string, PresenceUser>();
  presence.get(projectId)?.forEach((user) => unique.set(user.id, user));
  emitToProject(projectId, 'presence:update', {
    users: [...unique.values()].map((u) => ({ userId: u.id, name: u.name, email: u.email })),
  });
}

function leaveRoom(socket: Socket, projectId: string) {
  const room = roomForProject(projectId);
  void socket.leave(room);
  const state = socket.data as unknown as SocketState;
  state.rooms.delete(room);

  const members = presence.get(projectId);
  if (members) {
    members.delete(socket.id);
    if (members.size === 0) presence.delete(projectId);
  }
  broadcastPresence(projectId);
}

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.WEB_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    },
  });
  setIo(io);
  setActiveSocketsProvider(() => io.engine.clientsCount);

  // Authenticate the WebSocket handshake with the same JWT as REST requests.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('UNAUTHORIZED'));
      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, name: true },
      });
      if (!user) return next(new Error('UNAUTHORIZED'));
      (socket.data as unknown as SocketState).user = user;
      (socket.data as unknown as SocketState).rooms = new Set<string>();
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const state = socket.data as unknown as SocketState;
    const user = state.user;
    // Personal room for direct user events (notifications).
    void socket.join(roomForUser(user.id));

    socket.on(
      'project:join',
      async (payload: { projectId?: string }, ack?: (res: unknown) => void) => {
        const projectId = payload?.projectId;
        if (!projectId) return ack?.({ ok: false, code: 'BAD_REQUEST', message: 'projectId required' });
        try {
          const project = await prisma.project.findUnique({ where: { id: projectId } });
          if (!project) return ack?.({ ok: false, code: 'NOT_FOUND', message: 'Project not found' });

          const role = await resolveProjectRole(user.id, project);
          if (!role || !hasRole(role, 'VIEWER')) {
            return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Access denied' });
          }

          const room = roomForProject(projectId);
          await socket.join(room);
          state.rooms.add(room);
          const members = presence.get(projectId) ?? new Map<string, PresenceUser>();
          members.set(socket.id, user);
          presence.set(projectId, members);
          broadcastPresence(projectId);
          // Reconcile any events missed during disconnect/reconnect with an authoritative snapshot.
          const messages = await listProjectMessages(project);
          socket.emit('chat:sync', messages);
          ack?.({ ok: true });
        } catch (error) {
          logger.error({ error, projectId, userId: user.id }, 'project:join failed');
          ack?.({ ok: false, code: 'INTERNAL_ERROR', message: 'Could not join project' });
        }
      },
    );

    socket.on('project:leave', (payload: { projectId?: string }) => {
      if (payload?.projectId) leaveRoom(socket, payload.projectId);
    });

    socket.on(
      'chat:message',
      async (
        payload: { projectId?: string; body?: string },
        ack?: (res: unknown) => void,
      ) => {
        const projectId = payload?.projectId;
        if (!projectId || !socket.rooms.has(roomForProject(projectId))) {
          return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Join the project first' });
        }
        const parsed = chatMessageSchema.safeParse({ body: payload?.body });
        if (!parsed.success) {
          return ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'Message cannot be empty' });
        }
        try {
          const project = await prisma.project.findUnique({ where: { id: projectId } });
          if (!project) return ack?.({ ok: false, code: 'NOT_FOUND', message: 'Project not found' });

          const role = await resolveProjectRole(user.id, project);
          if (!role || !hasRole(role, 'MEMBER')) {
            return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Viewers cannot send messages' });
          }
          const message = await createProjectMessage(project, user.id, parsed.data.body);
          io.to(roomForProject(projectId)).emit('chat:message', message);
          ack?.({ ok: true, data: message });
        } catch (error) {
          logger.error({ error, projectId }, 'chat:message failed');
          ack?.({ ok: false, code: 'INTERNAL_ERROR', message: 'Could not send message' });
        }
      },
    );

    // Server-side typing timeouts prevent ghost "X is typing" indicators if a client crashes.
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const emitTyping = (projectId: string, isTyping: boolean) => {
      const room = roomForProject(projectId);
      if (!socket.rooms.has(room)) return;
      socket.to(room).emit('typing:update', {
        userId: user.id,
        name: user.name,
        typing: isTyping,
      });
    };
    socket.on('typing:start', (payload: { projectId?: string }) => {
      const projectId = payload?.projectId;
      if (!projectId || !socket.rooms.has(roomForProject(projectId))) return;
      const existing = typingTimers.get(projectId);
      if (existing) clearTimeout(existing);
      emitTyping(projectId, true);
      typingTimers.set(
        projectId,
        setTimeout(() => {
          typingTimers.delete(projectId);
          emitTyping(projectId, false);
        }, 8000),
      );
    });
    socket.on('typing:stop', (payload: { projectId?: string }) => {
      const projectId = payload?.projectId;
      if (!projectId) return;
      const timer = typingTimers.get(projectId);
      if (timer) {
        clearTimeout(timer);
        typingTimers.delete(projectId);
      }
      emitTyping(projectId, false);
    });

    // WhatsApp-style edit / delete / emoji reactions, broadcast live to the project room.
    socket.on('chat:edit', async (payload: unknown, ack?: (res: unknown) => void) => {
      const parsed = chatEditSchema.safeParse(payload);
      if (!parsed.success || !socket.rooms.has(roomForProject(parsed.data.projectId))) {
        return ack?.({ ok: false, code: 'BAD_REQUEST', message: 'Invalid edit request' });
      }
      const { projectId, messageId, body } = parsed.data;
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      const role = project ? await resolveProjectRole(user.id, project) : null;
      if (!project || !role || !hasRole(role, 'MEMBER')) {
        return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Access denied' });
      }
      const message = await editChatMessage(project, user.id, messageId, body);
      if (!message) return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Only the author can edit this message' });
      io.to(roomForProject(projectId)).emit('chat:edited', message);
      ack?.({ ok: true, message });
    });

    socket.on('chat:delete', async (payload: unknown, ack?: (res: unknown) => void) => {
      const parsed = chatDeleteSchema.safeParse(payload);
      if (!parsed.success || !socket.rooms.has(roomForProject(parsed.data.projectId))) {
        return ack?.({ ok: false, code: 'BAD_REQUEST', message: 'Invalid delete request' });
      }
      const { projectId, messageId } = parsed.data;
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      const role = project ? await resolveProjectRole(user.id, project) : null;
      if (!project || !role || !hasRole(role, 'MEMBER')) {
        return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Access denied' });
      }
      const ok = await deleteChatMessage(project, user.id, messageId);
      if (!ok) return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Not allowed to delete this message' });
      io.to(roomForProject(projectId)).emit('chat:deleted', { projectId, messageId });
      ack?.({ ok: true });
    });

    socket.on('chat:react', async (payload: unknown, ack?: (res: unknown) => void) => {
      const parsed = chatReactSchema.safeParse(payload);
      if (!parsed.success || !socket.rooms.has(roomForProject(parsed.data.projectId))) {
        return ack?.({ ok: false, code: 'BAD_REQUEST', message: 'Invalid reaction request' });
      }
      const { projectId, messageId, emoji } = parsed.data;
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      const role = project ? await resolveProjectRole(user.id, project) : null;
      if (!project || !role || !hasRole(role, 'VIEWER')) {
        return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Access denied' });
      }
      const message = await toggleChatReaction(project, user.id, messageId, emoji);
      if (!message) return ack?.({ ok: false, code: 'NOT_FOUND', message: 'Message not found' });
      io.to(roomForProject(projectId)).emit('chat:reaction', message);
      ack?.({ ok: true, message });
    });

    // WhatsApp-style read receipts: broadcast to room when a member views chat.
    socket.on('chat:read', (payload: { projectId?: string }) => {
      const projectId = payload?.projectId;
      if (projectId && socket.rooms.has(roomForProject(projectId))) {
        socket.to(roomForProject(projectId)).emit('chat:read', {
          projectId,
          userId: user.id,
          name: user.name,
          at: new Date().toISOString(),
        });
      }
    });

    // Real-time streaming AI copilot (token-by-token over the authenticated socket).
    const aiStreams = new Map<string, AbortController>();
    socket.on(
      'ai:ask',
      async (payload: unknown, ack?: (res: unknown) => void) => {
        const parsed = copilotAskSchema.safeParse(payload);
        if (!parsed.success) {
          return ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'A prompt is required' });
        }
        const { projectId, prompt, documentId } = parsed.data;
        const requestId = randomUUID();
        try {
          const project = await prisma.project.findUnique({ where: { id: projectId } });
          if (!project) return ack?.({ ok: false, code: 'NOT_FOUND', message: 'Project not found' });
          const role = await resolveProjectRole(user.id, project);
          if (!role || !hasRole(role, 'VIEWER')) {
            return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Access denied' });
          }
          const mutating = /\b(create|add|new|apply|rebalance|send|post|share)\b/i.test(prompt);
          if (mutating && !hasRole(role, 'MEMBER')) {
            return ack?.({ ok: false, code: 'FORBIDDEN', message: 'Viewers cannot run AI actions' });
          }

          const controller = new AbortController();
          aiStreams.set(requestId, controller);
          socket.emit('ai:start', { requestId, prompt });
          const result = await handleCopilotAsk({
            project,
            user,
            prompt,
            documentId,
            signal: controller.signal,
            onStart: () => socket.emit('ai:thinking', { requestId }),
            onChunk: (text) => socket.emit('ai:chunk', { requestId, text }),
          });
          socket.emit('ai:done', { requestId, ...result });
          ack?.({ ok: true, requestId });
        } catch (error) {
          const e = formatAppError(error);
          socket.emit('ai:error', { requestId, code: e.code, message: e.message });
          ack?.({ ok: false, code: e.code, message: e.message });
        } finally {
          aiStreams.delete(requestId);
        }
      },
    );
    socket.on('ai:stop', (payload: { requestId?: string }) => {
      if (payload?.requestId) {
        aiStreams.get(payload.requestId)?.abort();
        aiStreams.delete(payload.requestId);
      }
    });

    socket.on('disconnect', () => {
      aiStreams.forEach((controller) => controller.abort());
      aiStreams.clear();
      typingTimers.forEach((timer) => clearTimeout(timer));
      typingTimers.clear();
      state.rooms.forEach((room) => {
        const projectId = room.slice('project:'.length);
        emitTyping(projectId, false);
        leaveRoom(socket, projectId);
      });
    });
  });

  return io;
}
