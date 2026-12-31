import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';
import { resetAiRateLimit } from '../src/modules/ai/rateLimit';

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
type Session = { userId: string; token: string };

async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Workspace" CASCADE');
  resetAiRateLimit();
}

async function createUser(name: string, email: string): Promise<Session> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: 'Password123!' });
  return { userId: res.body.user.id, token: res.body.accessToken };
}

let ctx: Awaited<ReturnType<typeof setup>>;

async function setup() {
  await resetDb();
  const owner = await createUser('Owner', 'owner@example.com');
  const heavy = await createUser('Sam', 'sam@example.com');
  const light = await createUser('Alex', 'alex@example.com');
  const viewer = await createUser('Viewer', 'viewer@example.com');
  const outsider = await createUser('Outsider', 'outsider@example.com');

  const wsRes = await request(app)
    .post('/api/v1/workspaces')
    .set(bearer(owner.token))
    .send({ name: 'Acme', slug: 'acme' });
  const workspaceId = wsRes.body.id as string;
  await prisma.membership.createMany({
    data: [
      { workspaceId, userId: heavy.userId, role: 'MEMBER' },
      { workspaceId, userId: light.userId, role: 'MEMBER' },
      { workspaceId, userId: viewer.userId, role: 'VIEWER' },
    ],
  });
  const projectRes = await request(app)
    .post('/api/v1/projects')
    .set(bearer(owner.token))
    .send({ workspaceId, name: 'AI Platform', key: 'AI' });
  const projectId = projectRes.body.id as string;

  await prisma.task.createMany({
    data: [
      { projectId, number: 1, title: 'Ship authentication flow', status: 'DONE', priority: 'HIGH', position: 'V', storyPoints: 5, assigneeId: heavy.userId },
      { projectId, number: 2, title: 'Migrate billing database', status: 'IN_PROGRESS', priority: 'URGENT', position: 'V0V', storyPoints: 13, assigneeId: heavy.userId },
      { projectId, number: 3, title: 'Refactor notification worker', status: 'IN_PROGRESS', priority: 'MEDIUM', position: 'V0i', storyPoints: 8, assigneeId: heavy.userId },
      { projectId, number: 4, title: 'Write onboarding docs', status: 'TODO', priority: 'LOW', position: 'V0v', storyPoints: 3, assigneeId: light.userId },
    ],
  });
  return { owner, heavy, light, viewer, outsider, projectId };
}

beforeEach(async () => {
  ctx = await setup();
});
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe('AI evals (schema, grounding, caching)', () => {
  it('generates a schema-valid, data-grounded summary with cache HIT on repeat', async () => {
    const { owner, projectId } = ctx;
    const first = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/summary`)
      .set(bearer(owner.token));
    expect(first.status).toBe(200);
    expect(first.body.data.headline).toContain('1 of 4');
    expect(first.body.data.summary).toMatch(/4 tracked tasks/);
    expect(first.body.data.highlights.join(' ')).toContain('Ship authentication flow');
    expect(first.body.meta).toMatchObject({ cached: false, fallback: false, provider: 'mock-deterministic' });

    const second = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/summary`)
      .set(bearer(owner.token));
    expect(second.body.meta.cached).toBe(true);
    expect(second.body.data).toEqual(first.body.data);
  });

  it('breaks a task into a valid description and subtasks', async () => {
    const { owner, projectId } = ctx;
    const res = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/breakdown`)
      .set(bearer(owner.token))
      .send({ title: 'Add offline sync' });
    expect(res.status).toBe(200);
    expect(res.body.data.description).toContain('Add offline sync');
    expect(res.body.data.subtasks.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data.subtasks.length).toBeLessThanOrEqual(8);
    res.body.data.subtasks.forEach((s: { priority: string; storyPoints: number }) => {
      expect(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).toContain(s.priority);
      expect(s.storyPoints).toBeGreaterThanOrEqual(0);
    });
  });

  it('suggests a concrete reassignment and applies it with notification', async () => {
    const { owner, heavy, light, projectId } = ctx;
    const res = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/workload`)
      .set(bearer(owner.token));
    expect(res.status).toBe(200);
    const suggestion = res.body.data.suggestions[0];
    expect(suggestion).toBeDefined();
    expect(suggestion.toMemberId).toBe(light.userId);

    const applied = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/workload/apply`)
      .set(bearer(owner.token))
      .send({ taskId: suggestion.taskId, assigneeId: suggestion.toMemberId });
    expect(applied.status).toBe(200);
    expect(applied.body.assigneeId).toBe(light.userId);
    expect(applied.body.version).toBe(2);

    const notifications = await request(app)
      .get('/api/v1/notifications')
      .set(bearer(light.token));
    expect(notifications.body.unreadCount).toBe(1);
    expect(notifications.body.data[0].title).toContain('TeamFlow AI');
    expect(heavy.userId).toBeTruthy();
  });

  it('generates distinct, title-specific descriptions and shares summaries to chat', async () => {
    const { owner, projectId } = ctx;

    const ui = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/task-description`)
      .set(bearer(owner.token))
      .send({ title: 'Check the UI/UX of v3 mobile interface' });
    expect(ui.status).toBe(200);
    expect(ui.body.data.description).toContain('Check the UI/UX of v3 mobile interface');
    expect(ui.body.data.description).toContain('accessibility');

    const api = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/task-description`)
      .set(bearer(owner.token))
      .send({ title: 'Fix the Bugs in API' });
    expect(api.status).toBe(200);
    expect(api.body.data.description).toContain('Fix the Bugs in API');
    expect(api.body.data.description).not.toBe(ui.body.data.description);
    expect(api.body.data.acceptanceCriteria.join(' ')).toContain('Zod');

    const cachedRepeat = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/task-description`)
      .set(bearer(owner.token))
      .send({ title: 'Fix the Bugs in API' });
    expect(cachedRepeat.body.meta.cached).toBe(true);

    const shared = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/share`)
      .set(bearer(owner.token))
      .send({ text: 'Sprint summary: 1 of 4 tasks done, 0 overdue.' });
    expect(shared.status).toBe(201);
    expect(shared.body.body).toContain('Sprint summary');

    const messages = await request(app)
      .get(`/api/v1/projects/${projectId}/messages`)
      .set(bearer(owner.token));
    expect(messages.body.data.some((m: { id: string }) => m.id === shared.body.id)).toBe(true);
  });

  it('generates a real PDF document from a prompt with a signed preview URL', async () => {
    const { owner, projectId } = ctx;
    const res = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/documents/generate`)
      .set(bearer(owner.token))
      .send({ prompt: 'Generate a PDF about JWT security best practices' });
    expect(res.status).toBe(201);
    expect(res.body.format).toBe('pdf');
    expect(res.body.sizeBytes).toBeGreaterThan(500);
    expect(res.body.previewUrl).toContain('/api/v1/ai/documents/');

    const file = await request(app).get(res.body.previewUrl);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(
      (await request(app).get(`/api/v1/ai/documents/${res.body.id}?token=invalid`)).status,
    ).toBe(401);
  });

  it('generates a valid multi-slide PPTX presentation', async () => {
    const { owner, projectId } = ctx;
    const res = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/presentation`)
      .set(bearer(owner.token))
      .send({ prompt: 'Software engineering', slides: 4 });
    expect(res.status).toBe(201);
    expect(res.body.format).toBe('pptx');
    expect(res.body.sizeBytes).toBeGreaterThan(800);

    const file = await request(app).get(res.body.previewUrl);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('presentationml');
  });

  it('connects runtime AI/search keys for admins and keeps generated PDFs prompt-free', async () => {
    const { owner, viewer, projectId } = ctx;
    const status = await request(app).get('/api/v1/ai/settings/status').set(bearer(owner.token));
    expect(status.status).toBe(200);
    expect(status.body.aiConnected).toBe(false);

    const denied = await request(app)
      .post('/api/v1/ai/settings')
      .set(bearer(viewer.token))
      .send({ aiApiKey: 'test-key' });
    expect(denied.status).toBe(403);

    const saved = await request(app)
      .post('/api/v1/ai/settings')
      .set(bearer(owner.token))
      .send({ aiApiKey: 'runtime-test-key', searchApiKey: 'search-test-key' });
    expect(saved.status).toBe(200);
    expect(saved.body.aiConnected).toBe(true);
    expect(saved.body.searchConnected).toBe(true);
    expect(saved.body).not.toHaveProperty('aiApiKey');

    const cleared = await request(app).delete('/api/v1/ai/settings').set(bearer(owner.token));
    expect(cleared.status).toBe(200);
    expect(cleared.body.aiConnected).toBe(false);

    const pdf = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/documents/generate`)
      .set(bearer(owner.token))
      .send({ prompt: 'Generate a PDF about JWT security best practices', pages: 2 });
    expect(pdf.status).toBe(201);
    const file = await request(app).get(pdf.body.previewUrl);
    expect(file.status).toBe(200);
    expect(file.body.toString('latin1')).not.toContain('Prompt:');
  });

  it('enforces rate limits and project permissions', async () => {
    const { owner, viewer, outsider, projectId } = ctx;
    expect(
      (await request(app).post(`/api/v1/projects/${projectId}/ai/breakdown`).set(bearer(viewer.token)).send({ title: 'Forbidden' })).status,
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/projects/${projectId}/ai/summary`).set(bearer(outsider.token))).status,
    ).toBe(403);

    // 12 allowed, 13th rejected (varying input avoids prompt cache).
    for (let i = 0; i < 12; i++) {
      const res = await request(app)
        .post(`/api/v1/projects/${projectId}/ai/breakdown`)
        .set(bearer(owner.token))
        .send({ title: `Task variation ${i}` });
      expect(res.status).toBe(200);
    }
    const limited = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/breakdown`)
      .set(bearer(owner.token))
      .send({ title: 'One too many' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('AI_RATE_LIMITED');
  });

  it('generates a valid OOXML Word (.docx) document', async () => {
    const { owner, projectId } = ctx;
    const res = await request(app)
      .post(`/api/v1/projects/${projectId}/ai/documents/generate`)
      .set(bearer(owner.token))
      .send({ prompt: 'Word document about Artificial Intelligence', format: 'docx' });
    expect(res.status).toBe(201);
    expect(res.body.format).toBe('docx');
    expect(res.body.title.toLowerCase()).toContain('artificial intelligence');
    const file = await request(app)
      .get(res.body.previewUrl)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c) => chunks.push(Buffer.from(c)));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('wordprocessingml.document');
    expect((file.body as Buffer).subarray(0, 2).toString()).toBe('PK');
  });
});
