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

beforeEach(async () => {
  await resetDb();
  const owner = await createUser('Owner', 'owner@example.com');
  const member = await createUser('Member', 'member@example.com');
  const outsider = await createUser('Outsider', 'outsider@example.com');

  const wsRes = await request(app)
    .post('/api/v1/workspaces')
    .set(bearer(owner.token))
    .send({ name: 'Acme', slug: 'acme' });
  const workspaceId = wsRes.body.id as string;
  await prisma.membership.create({ data: { workspaceId, userId: member.userId, role: 'MEMBER' } });
  const projectRes = await request(app)
    .post('/api/v1/projects')
    .set(bearer(owner.token))
    .send({ workspaceId, name: 'Metrics', key: 'MET' });
  const projectId = projectRes.body.id as string;

  await prisma.task.createMany({
    data: [
      { projectId, number: 1, title: 'Done A', status: 'DONE', position: 'V', storyPoints: 5, assigneeId: owner.userId, createdAt: new Date(Date.now() - 72 * 3600_000), updatedAt: new Date(Date.now() - 24 * 3600_000) },
      { projectId, number: 2, title: 'Done B', status: 'DONE', position: 'V0V', storyPoints: 3, assigneeId: member.userId, createdAt: new Date(Date.now() - 48 * 3600_000), updatedAt: new Date(Date.now() - 2 * 3600_000) },
      { projectId, number: 3, title: 'Open A', status: 'IN_PROGRESS', position: 'V0i', storyPoints: 8, assigneeId: member.userId, dueDate: new Date(Date.now() - 3600_000) },
      { projectId, number: 4, title: 'Open B', status: 'TODO', position: 'V0v', storyPoints: 13, assigneeId: owner.userId },
    ],
  });
});

afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

async function login(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'Password123!' });
  return res.body.accessToken as string;
}

describe('Analytics & caching', () => {
  it('returns accurate SQL aggregations and caches/deduplicates repeated reads', async () => {
    const viewerToken = await login('owner@example.com');
    const project = await prisma.project.findFirstOrThrow({ where: { key: 'MET' } });
    const projectId = project.id;

    const first = await request(app)
      .get(`/api/v1/projects/${projectId}/analytics?days=14`)
      .set(bearer(viewerToken));
    expect(first.status).toBe(200);
    expect(first.body.meta.cache).toBe('MISS');
    expect(first.body.summary).toMatchObject({
      totalTasks: 4,
      completedTasks: 2,
      completionRate: 50,
      totalPoints: 29,
      completedPoints: 8,
      overdueTasks: 1,
      teamMembers: 2,
    });
    expect(first.body.burndown).toHaveLength(14);
    expect(first.body.burndown[13].remainingPoints).toBe(21);
    expect(first.body.velocity.length).toBeGreaterThan(0);
    expect(first.body.workload).toHaveLength(2);
    expect(first.body.workload.find((w: { name: string }) => w.name === 'Member')).toMatchObject({
      openTasks: 1,
      openPoints: 8,
      overdue: 1,
      overloaded: false,
    });

    // Second identical request is served from cache.
    const second = await request(app)
      .get(`/api/v1/projects/${projectId}/analytics?days=14`)
      .set(bearer(viewerToken));
    expect(second.body.meta.cache).toBe('HIT');
    expect(second.body.summary.totalTasks).toBe(4);

    // A mutation invalidates the project's cache.
    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(bearer(viewerToken))
      .send({ title: 'New task', storyPoints: 3 });
    expect(created.status).toBe(201);

    const third = await request(app)
      .get(`/api/v1/projects/${projectId}/analytics?days=14`)
      .set(bearer(viewerToken));
    expect(third.body.meta.cache).toBe('MISS');
    expect(third.body.summary.totalTasks).toBe(5);
  });

  it('blocks outsiders from analytics', async () => {
    const outsiderToken = await login('outsider@example.com');
    const project = await prisma.project.findFirstOrThrow({ where: { key: 'MET' } });
    const res = await request(app)
      .get(`/api/v1/projects/${project.id}/analytics`)
      .set(bearer(outsiderToken));
    expect(res.status).toBe(403);
  });
});
