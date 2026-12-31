import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const PNG_BYTES = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

type Session = { userId: string; token: string };

async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Workspace" CASCADE');
}

async function createUser(name: string, email: string): Promise<Session> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: 'Password123!' });
  return { userId: res.body.user.id, token: res.body.accessToken };
}

async function setup() {
  await resetDb();
  const owner = await createUser('Owner', 'owner@example.com');
  const member = await createUser('Sam', 'sam@example.com');
  const viewer = await createUser('Viewer', 'viewer@example.com');
  const outsider = await createUser('Outsider', 'outsider@example.com');

  const wsRes = await request(app)
    .post('/api/v1/workspaces')
    .set(bearer(owner.token))
    .send({ name: 'Acme', slug: 'acme' });
  const workspaceId = wsRes.body.id as string;
  await prisma.membership.createMany({
    data: [
      { workspaceId, userId: member.userId, role: 'MEMBER' },
      { workspaceId, userId: viewer.userId, role: 'VIEWER' },
    ],
  });
  const projectRes = await request(app)
    .post('/api/v1/projects')
    .set(bearer(owner.token))
    .send({ workspaceId, name: 'Collab', key: 'COL' });
  const projectId = projectRes.body.id as string;
  const taskRes = await request(app)
    .post(`/api/v1/projects/${projectId}/tasks`)
    .set(bearer(owner.token))
    .send({ title: 'Review UI' });
  return { owner, member, viewer, outsider, projectId, taskId: taskRes.body.id as string };
}

let ctx: Awaited<ReturnType<typeof setup>>;

beforeEach(async () => {
  ctx = await setup();
});
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe('Comments & mentions', () => {
  it('creates comments and notifies @mentioned members', async () => {
    const { owner, member, viewer, projectId, taskId } = ctx;

    const blocked = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${taskId}/comments`)
      .set(bearer(viewer.token))
      .send({ body: 'Cannot comment' });
    expect(blocked.status).toBe(403);

    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${taskId}/comments`)
      .set(bearer(owner.token))
      .send({ body: 'Hey @sam please review this before Friday' });
    expect(created.status).toBe(201);
    expect(created.body.author.name).toBe('Owner');

    const list = await request(app)
      .get(`/api/v1/projects/${projectId}/tasks/${taskId}/comments`)
      .set(bearer(viewer.token));
    expect(list.body.data).toHaveLength(1);

    const notifications = await request(app)
      .get('/api/v1/notifications')
      .set(bearer(member.token));
    expect(notifications.status).toBe(200);
    expect(notifications.body.unreadCount).toBe(1);
    expect(notifications.body.data[0].type).toBe('COMMENT_MENTION');
  });
});

describe('Attachments', () => {
  it('uploads, authorizes, serves, and deletes task files', async () => {
    const { owner, outsider, projectId, taskId } = ctx;

    const badType = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${taskId}/attachments`)
      .set(bearer(owner.token))
      .attach('file', Buffer.from('MZ binary'), {
        filename: 'virus.exe',
        contentType: 'application/octet-stream',
      });
    expect(badType.status).toBe(400);
    expect(badType.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    const uploaded = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${taskId}/attachments`)
      .set(bearer(owner.token))
      .attach('file', PNG_BYTES, { filename: 'screenshot.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.filename).toBe('screenshot.png');
    const attachmentId = uploaded.body.id as string;

    const download = await request(app)
      .get(`/api/v1/projects/${projectId}/attachments/${attachmentId}`)
      .set(bearer(owner.token));
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('image/png');

    const blocked = await request(app)
      .get(`/api/v1/projects/${projectId}/attachments/${attachmentId}`)
      .set(bearer(outsider.token));
    expect(blocked.status).toBe(403);

    expect(
      (await request(app).delete(`/api/v1/projects/${projectId}/attachments/${attachmentId}`).set(bearer(owner.token))).status,
    ).toBe(204);
    expect(
      (await request(app).get(`/api/v1/projects/${projectId}/attachments/${attachmentId}`).set(bearer(owner.token))).status,
    ).toBe(404);
  });
});

describe('Chat attachments', () => {
  it('uploads an image with a caption, persists it, and authorizes downloads', async () => {
    const { owner, outsider, projectId } = ctx;
    const sent = await request(app)
      .post(`/api/v1/projects/${projectId}/chat/attachments`)
      .set(bearer(owner.token))
      .field('caption', 'Screenshot of the bug')
      .attach('file', PNG_BYTES, { filename: 'bug.png', contentType: 'image/png' });
    expect(sent.status).toBe(201);
    expect(sent.body.body).toBe('Screenshot of the bug');
    expect(sent.body.attachments).toHaveLength(1);
    expect(sent.body.attachments[0].filename).toBe('bug.png');

    const history = await request(app)
      .get(`/api/v1/projects/${projectId}/messages`)
      .set(bearer(owner.token));
    expect(history.body.data[0].attachments[0].id).toBe(sent.body.attachments[0].id);

    const download = await request(app)
      .get(sent.body.attachments[0].url)
      .set(bearer(owner.token));
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('image/png');

    expect(
      (await request(app).get(sent.body.attachments[0].url).set(bearer(outsider.token))).status,
    ).toBe(403);

    // Signed preview URL works without Bearer header but rejects invalid tokens.
    const preview = await request(app).get(sent.body.attachments[0].previewUrl);
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toContain('image/png');
    expect(
      (await request(app).get(`/api/v1/attachments/${sent.body.attachments[0].id}?token=invalid`)).status,
    ).toBe(401);
  });
});

describe('Notifications', () => {
  it('notifies assignees and marks notifications as read', async () => {
    const { owner, member, projectId } = ctx;

    const assigned = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(owner.token))
      .send({ title: 'Assigned work', assigneeId: member.userId });
    expect(assigned.status).toBe(201);

    const list = await request(app).get('/api/v1/notifications').set(bearer(member.token));
    expect(list.body.unreadCount).toBe(1);
    expect(list.body.data[0].type).toBe('TASK_ASSIGNED');

    const notificationId = list.body.data[0].id as string;
    expect(
      (await request(app).patch(`/api/v1/notifications/${notificationId}/read`).set(bearer(member.token))).status,
    ).toBe(200);
    const afterRead = await request(app).get('/api/v1/notifications').set(bearer(member.token));
    expect(afterRead.body.unreadCount).toBe(0);
  });

  it('supports cloud REST chat create, edit, reactions, and author-only delete', async () => {
    const { owner, member, projectId } = await setup();

    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/messages`)
      .set(bearer(owner.token))
      .send({ body: 'Hello cloud' });
    expect(created.status).toBe(201);
    const messageId = created.body.id as string;

    const edited = await request(app)
      .patch(`/api/v1/projects/${projectId}/messages/${messageId}`)
      .set(bearer(owner.token))
      .send({ body: 'Hello cloud team' });
    expect(edited.status).toBe(200);
    expect(edited.body.body).toBe('Hello cloud team');
    expect(edited.body.editedAt).toBeTruthy();

    const forbiddenEdit = await request(app)
      .patch(`/api/v1/projects/${projectId}/messages/${messageId}`)
      .set(bearer(member.token))
      .send({ body: 'hijacked' });
    expect(forbiddenEdit.status).toBe(403);

    const reacted = await request(app)
      .post(`/api/v1/projects/${projectId}/messages/${messageId}/react`)
      .set(bearer(member.token))
      .send({ emoji: '👍' });
    expect(reacted.status).toBe(200);
    expect(reacted.body.reactions[0].emoji).toBe('👍');

    expect(
      (await request(app).post(`/api/v1/projects/${projectId}/typing`).set(bearer(member.token)).send({ typing: true })).status,
    ).toBe(204);

    expect(
      (await request(app).delete(`/api/v1/projects/${projectId}/messages/${messageId}`).set(bearer(member.token))).status,
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/v1/projects/${projectId}/messages/${messageId}`).set(bearer(owner.token))).status,
    ).toBe(204);
  });
});
