import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';
import { initSocketServer } from '../src/realtime/socket';

let httpServer: HttpServer;
let baseUrl: string;
const clients: Socket[] = [];
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Workspace" CASCADE');
}

async function createUser(name: string, email: string) {
  const res = await request(createApp())
    .post('/api/v1/auth/register')
    .send({ name, email, password: 'Password123!' });
  return { userId: res.body.user.id as string, token: res.body.accessToken as string };
}

function connect(token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(baseUrl, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(client);
    client.once('connect', () => resolve(client));
    client.once('connect_error', (error) => reject(error));
  });
}

function emitAck<T = { ok: boolean; code?: string }>(
  client: Socket,
  event: string,
  payload: unknown,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event} ack`)), 4000);
    client.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function once<T>(client: Socket, event: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), 8000);
    client.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

beforeAll(async () => {
  httpServer = createServer(createApp());
  initSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  baseUrl = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(() => {
  clients.splice(0).forEach((client) => client.disconnect());
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await resetDb();
  await prisma.$disconnect();
});

async function setup() {
  await resetDb();
  const owner = await createUser('Owner', 'owner@example.com');
  const member = await createUser('Member', 'member@example.com');
  const outsider = await createUser('Outsider', 'outsider@example.com');

  const wsRes = await request(createApp())
    .post('/api/v1/workspaces')
    .set(bearer(owner.token))
    .send({ name: 'Acme', slug: 'acme' });
  const workspaceId = wsRes.body.id as string;
  await prisma.membership.create({
    data: { workspaceId, userId: member.userId, role: 'MEMBER' },
  });
  const projectRes = await request(createApp())
    .post('/api/v1/projects')
    .set(bearer(owner.token))
    .send({ workspaceId, name: 'Realtime App', key: 'RT' });
  return { owner, member, outsider, projectId: projectRes.body.id as string };
}

describe('Real-time collaboration', () => {
  it('rejects unauthenticated socket handshakes', async () => {
    await expect(connect()).rejects.toThrow('UNAUTHORIZED');
  });

  it('authenticates project rooms and broadcasts deduplicated presence', async () => {
    const { owner, member, outsider, projectId } = await setup();
    const a = await connect(owner.token);
    const firstPresence = once<{ users: Array<{ userId: string }> }>(a, 'presence:update');
    expect(await emitAck(a, 'project:join', { projectId })).toEqual({ ok: true });
    expect((await firstPresence).users).toHaveLength(1);

    const b = await connect(member.token);
    const secondPresence = once<{ users: Array<{ userId: string }> }>(a, 'presence:update');
    expect(await emitAck(b, 'project:join', { projectId })).toEqual({ ok: true });
    const users = (await secondPresence).users;
    expect(users).toHaveLength(2);
    expect(users.map((u) => u.userId).sort()).toEqual([owner.userId, member.userId].sort());

    // A non-member cannot join the room.
    const outsiderSocket = await connect(outsider.token);
    const denied = await emitAck(outsiderSocket, 'project:join', { projectId });
    expect(denied).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });

  it('broadcasts chat messages to the room and persists them', async () => {
    const { owner, member, projectId } = await setup();
    const a = await connect(owner.token);
    const b = await connect(member.token);
    await emitAck(a, 'project:join', { projectId });
    await emitAck(b, 'project:join', { projectId });

    const incoming = once<{ body: string; author: { name: string } }>(b, 'chat:message');
    const ack = await emitAck<{ ok: boolean; data: { id: string } }>(a, 'chat:message', {
      projectId,
      body: 'Shipping the board today!',
    });
    expect(ack.ok).toBe(true);
    expect((await incoming).body).toBe('Shipping the board today!');

    const history = await request(createApp()).get(`/api/v1/projects/${projectId}/messages`).set(bearer(member.token));
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].id).toBe(ack.data.id);
  });

  it('supports WhatsApp-style edit, delete and emoji reactions with authorization', async () => {
    const { owner, member, projectId } = await setup();
    const a = await connect(owner.token);
    const b = await connect(member.token);
    await emitAck(a, 'project:join', { projectId });
    await emitAck(b, 'project:join', { projectId });

    const sent = once<{ id: string; body: string }>(b, 'chat:message');
    a.emit('chat:message', { projectId, body: 'Hello team' });
    const msg = await sent;

    const reacted = once<{ reactions: Array<{ emoji: string; users: Array<{ id: string }> }> }>(b, 'chat:reaction');
    a.emit('chat:react', { projectId, messageId: msg.id, emoji: '👍' });
    expect((await reacted).reactions[0]).toMatchObject({ emoji: '👍' });

    // Non-author (even an ADMIN) cannot edit or delete someone else's message.
    const denied = await new Promise<{ ok: boolean }>((resolve) =>
      b.emit('chat:edit', { projectId, messageId: msg.id, body: 'hijacked' }, resolve),
    );
    expect(denied.ok).toBe(false);
    const deleteDenied = await new Promise<{ ok: boolean }>((resolve) =>
      b.emit('chat:delete', { projectId, messageId: msg.id }, resolve),
    );
    expect(deleteDenied.ok).toBe(false);

    const edited = once<{ body: string; editedAt: string | null }>(b, 'chat:edited');
    a.emit('chat:edit', { projectId, messageId: msg.id, body: 'Hello everyone' });
    const updated = await edited;
    expect(updated.body).toBe('Hello everyone');
    expect(updated.editedAt).toBeTruthy();

    const deleted = once<{ messageId: string }>(b, 'chat:deleted');
    a.emit('chat:delete', { projectId, messageId: msg.id });
    expect((await deleted).messageId).toBe(msg.id);

    const history = await request(createApp())
      .get(`/api/v1/projects/${projectId}/messages`)
      .set(bearer(owner.token));
    expect(history.body.data[0].deletedAt).toBeTruthy();
  });

  it('broadcasts typing indicators to other room members', async () => {
    const { owner, member, projectId } = await setup();
    const a = await connect(owner.token);
    const b = await connect(member.token);
    await emitAck(a, 'project:join', { projectId });
    await emitAck(b, 'project:join', { projectId });

    const started = once<{ name: string; typing: boolean }>(b, 'typing:update');
    a.emit('typing:start', { projectId });
    expect(await started).toMatchObject({ name: 'Owner', typing: true });

    const stopped = once<{ typing: boolean }>(b, 'typing:update');
    a.emit('typing:stop', { projectId });
    expect((await stopped).typing).toBe(false);
  });

  it('streams a grounded AI copilot answer and persists the conversation', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const chunks: string[] = [];
    s.on('ai:chunk', (payload: { text: string }) => chunks.push(payload.text));
    const done = once<{ message: { content: string; role: string }; toolUsed: string }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', { projectId, prompt: 'Summarize the sprint' });
    const result = await done;

    expect(chunks.length).toBeGreaterThan(3);
    expect(result.message.content).toBe(chunks.join(''));
    expect(result.toolUsed).toBe('project_summary');

    const history = await request(createApp())
      .get(`/api/v1/projects/${projectId}/ai/conversation`)
      .set(bearer(owner.token));
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data[0].role).toBe('USER');
    expect(history.body.data[1].role).toBe('ASSISTANT');
  });

  it('answers a general question based on the question, not forced project stats', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const done = once<{ message: { content: string }; toolUsed: string }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', { projectId, prompt: 'who is Karne Siddhartha' });
    const result = await done;

    expect(result.toolUsed).toBe('general_assistant');
    expect(result.message.content).toContain('Karne Siddhartha is not listed');
    expect(result.message.content).not.toContain('tracked tasks');
  });

  it('generates an image from a prompt and serves it via signed preview URL', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const done = once<{
      toolUsed: string;
      message: { content: string; image?: { previewUrl: string; provider: string } };
    }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', {
      projectId,
      prompt: 'generate an image of a sunset over the ocean',
    });
    const result = await done;

    expect(result.toolUsed).toBe('generate_image');
    expect(result.message.image?.previewUrl).toContain('/api/v1/ai/images/');
    const preview = await request(createApp()).get(result.message.image!.previewUrl);
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toContain('image/');
  });

  it('respects requested line count for a task description', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const done = once<{ message: { content: string }; toolUsed: string }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', {
      projectId,
      prompt: 'Give me a small description of UI/UX interface testing for 3 lines',
    });
    const result = await done;
    expect(result.toolUsed).toBe('task_description');
    expect(result.message.content.split('\n').filter((l) => l.trim()).length).toBeLessThanOrEqual(3);
    expect(result.message.content).not.toContain('Suggested:');
  });

  it('uploads a document and answers questions grounded in its content', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const uploaded = await request(createApp())
      .post(`/api/v1/projects/${projectId}/ai/documents`)
      .set(bearer(owner.token))
      .attach('file', Buffer.from('TeamFlow Launch Plan\nThe release date is 15 March 2027. Quantum caching is the main performance milestone.'), {
        filename: 'launch-plan.txt',
        contentType: 'text/plain',
      });
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.previewChars).toBeGreaterThan(20);

    const done = once<{ message: { content: string }; toolUsed: string }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', {
      projectId,
      documentId: uploaded.body.id,
      prompt: 'What is the release date in this document?',
    });
    const result = await done;
    expect(result.toolUsed).toBe('document_qa');
    expect(result.message.content).toContain('15 March 2027');
  });

  it('executes AI create-task tool and broadcasts the new task live', async () => {
    const { owner, projectId } = await setup();
    const s = await connect(owner.token);
    await emitAck(s, 'project:join', { projectId });

    const created = once<{ task: { title: string; description: string | null } }>(s, 'task:created');
    const done = once<{ toolUsed: string; message: { content: string } }>(s, 'ai:done');
    await emitAck(s, 'ai:ask', {
      projectId,
      prompt: 'Create a task called "Add offline sync for tasks"',
    });

    expect((await created).task.title).toBe('Add offline sync for tasks');
    expect((await done).toolUsed).toBe('create_task');
  });

  it('pushes REST task mutations to connected collaborators', async () => {
    const { owner, member, projectId } = await setup();
    const a = await connect(owner.token);
    const b = await connect(member.token);
    await emitAck(a, 'project:join', { projectId });
    await emitAck(b, 'project:join', { projectId });

    const pushed = once<{ task: { title: string; status: string } }>(b, 'task:created');
    const created = await request(createApp())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(owner.token))
      .send({ title: 'Live sync task' });
    expect(created.status).toBe(201);
    expect((await pushed).task.title).toBe('Live sync task');
  });
});
