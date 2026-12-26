import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Workspace" CASCADE');
}

type Session = { userId: string; token: string };

async function createUser(name: string, email: string): Promise<Session> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: 'Password123!' });
  return { userId: res.body.user.id, token: res.body.accessToken };
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

async function setup() {
  const owner = await createUser('Owner', 'owner@example.com');
  const member = await createUser('Member', 'member@example.com');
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
    .send({ workspaceId, name: 'Web App', key: 'WEB', description: 'Main app' });
  return { owner, member, viewer, outsider, workspaceId, projectId: projectRes.body.id as string };
}

describe('Projects & Tasks', () => {
  it('requires ADMIN role to create projects and prevents duplicate keys', async () => {
    const { owner, viewer, workspaceId } = await setup();

    const forbidden = await request(app)
      .post('/api/v1/projects')
      .set(bearer(viewer.token))
      .send({ workspaceId, name: 'Secret', key: 'SEC' });
    expect(forbidden.status).toBe(403);

    const duplicate = await request(app)
      .post('/api/v1/projects')
      .set(bearer(owner.token))
      .send({ workspaceId, name: 'Another', key: 'WEB' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('KEY_TAKEN');
  });

  it('creates tasks with sequential keys and preserves fractional order on moves', async () => {
    const { owner, projectId } = await setup();
    const createTask = (title: string) =>
      request(app).post(`/api/v1/projects/${projectId}/tasks`).set(bearer(owner.token)).send({ title });

    const t1 = (await createTask('First')).body;
    const t2 = (await createTask('Second')).body;
    const t3 = (await createTask('Third')).body;

    expect([t1.number, t2.number, t3.number]).toEqual([1, 2, 3]);
    expect(t1.position < t2.position && t2.position < t3.position).toBe(true);

    // Move Third between First and Second.
    const moved = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${t3.id}/move`)
      .set(bearer(owner.token))
      .send({
        status: 'TODO',
        beforeTaskId: t1.id,
        afterTaskId: t2.id,
        version: t3.version,
      });
    expect(moved.status).toBe(200);
    expect(moved.body.version).toBe(t3.version + 1);
    expect(t1.position < moved.body.position && moved.body.position < t2.position).toBe(true);

    // Stale client version → 409 conflict instead of silently overwriting.
    const stale = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${t3.id}/move`)
      .set(bearer(owner.token))
      .send({ status: 'IN_PROGRESS', beforeTaskId: null, afterTaskId: null, version: t3.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('TASK_CONFLICT');
  });

  it('enforces permissions and tenant isolation on task endpoints', async () => {
    const { owner, viewer, outsider, projectId } = await setup();
    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(owner.token))
      .send({ title: 'Build login', assigneeId: viewer.userId });
    expect(created.status).toBe(201);
    const task = created.body;

    expect((await request(app).get(`/api/v1/projects/${projectId}/tasks`).set(bearer(viewer.token))).status).toBe(200);
    expect((await request(app).get(`/api/v1/projects/${projectId}/tasks`).set(bearer(outsider.token))).status).toBe(403);

    const viewerCreate = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(viewer.token))
      .send({ title: 'Nope' });
    expect(viewerCreate.status).toBe(403);

    const viewerMove = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks/${task.id}/move`)
      .set(bearer(viewer.token))
      .send({ status: 'DONE', version: task.version });
    expect(viewerMove.status).toBe(403);

    // Non-member cannot be assigned to a task.
    const badAssignee = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(owner.token))
      .send({ title: 'Invalid assignee', assigneeId: outsider.userId });
    expect(badAssignee.status).toBe(400);
    expect(badAssignee.body.error.code).toBe('INVALID_ASSIGNEE');
  });

  it('updates task fields, logs activities, and deletes tasks', async () => {
    const { owner, member, projectId } = await setup();
    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(owner.token))
      .send({ title: 'Write docs', priority: 'LOW' });
    const task = created.body;

    const patched = await request(app)
      .patch(`/api/v1/projects/${projectId}/tasks/${task.id}`)
      .set(bearer(member.token))
      .send({ title: 'Write API docs', priority: 'HIGH', storyPoints: 5, version: task.version });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ title: 'Write API docs', priority: 'HIGH', storyPoints: 5, version: 2 });

    const conflict = await request(app)
      .patch(`/api/v1/projects/${projectId}/tasks/${task.id}`)
      .set(bearer(owner.token))
      .send({ title: 'Stale edit', version: task.version });
    expect(conflict.status).toBe(409);

    const activities = await request(app)
      .get(`/api/v1/projects/${projectId}/activities`)
      .set(bearer(owner.token));
    expect(activities.status).toBe(200);
    expect(activities.body.data.map((a: { action: string }) => a.action)).toContain('CREATED');
    expect(activities.body.data.map((a: { action: string }) => a.action)).toContain('UPDATED');

    expect(
      (await request(app).delete(`/api/v1/projects/${projectId}/tasks/${task.id}`).set(bearer(owner.token))).status,
    ).toBe(204);
    expect(
      (await request(app).get(`/api/v1/projects/${projectId}/tasks`).set(bearer(owner.token))).body.data,
    ).toHaveLength(0);
  });
});
