import type { Server } from 'socket.io';

let io: Server | null = null;

export const roomForProject = (projectId: string) => `project:${projectId}`;
export const roomForUser = (userId: string) => `user:${userId}`;

export function setIo(server: Server | null) {
  io = server;
}

/** Broadcast a server event to everyone in a project's room (no-op in REST-only tests). */
export function emitToProject<T>(projectId: string, event: string, payload: T) {
  io?.to(roomForProject(projectId)).emit(event, payload);
}

/** Push a user-scoped event (e.g. notification) to all of that user's active sockets. */
export function emitToUser<T>(userId: string, event: string, payload: T) {
  io?.to(roomForUser(userId)).emit(event, payload);
}
