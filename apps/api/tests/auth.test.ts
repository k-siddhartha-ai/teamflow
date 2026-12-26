import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';
import { REFRESH_COOKIE } from '../src/utils/cookies';

const app = createApp();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Workspace" CASCADE');
}

async function registerUser(name: string, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({
    name,
    email,
    password: 'Password123!',
  });
  return { agent, res, token: res.body.accessToken as string };
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

describe('Authentication', () => {
  it('registers a user, creates an owner workspace, and sets an httpOnly refresh cookie', async () => {
    const { token, res } = await registerUser('Alice Dev', 'alice@example.com');

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Alice Dev', email: 'alice@example.com' });
    expect(typeof token).toBe('string');
    const cookie = res.headers['set-cookie']?.[0] as string;
    expect(cookie).toContain(`${REFRESH_COOKIE}=`);
    expect(cookie).toContain('HttpOnly');

    const me = await request(app).get('/api/v1/auth/me').set(bearer(token));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('alice@example.com');

    const workspaces = await request(app).get('/api/v1/workspaces').set(bearer(token));
    expect(workspaces.status).toBe(200);
    expect(workspaces.body.data).toHaveLength(1);
    expect(workspaces.body.data[0].role).toBe('OWNER');
  });

  it('rejects duplicate registration with 409', async () => {
    await registerUser('Alice', 'alice@example.com');
    const { res } = await registerUser('Alice Two', 'alice@example.com');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('logs in with valid credentials and rejects wrong passwords', async () => {
    await registerUser('Alice', 'alice@example.com');

    const wrong = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword!',
    });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');

    const right = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123!',
    });
    expect(right.status).toBe(200);
    expect(right.body.accessToken).toBeDefined();
  });

  it('rotates refresh tokens and revokes the whole family on reuse detection', async () => {
    const { agent, res } = await registerUser('Alice', 'alice@example.com');
    const firstCookie: string = res.headers['set-cookie'][0];

    const rotated = await agent.post('/api/v1/auth/refresh');
    expect(rotated.status).toBe(200);
    expect(rotated.body.accessToken).toBeDefined();
    const secondCookie: string = rotated.headers['set-cookie'][0];
    expect(secondCookie).not.toBe(firstCookie);

    // Replaying the old token signals theft → entire family is revoked.
    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie.split(';')[0]);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondCookie.split(';')[0]);
    expect(afterRevoke.status).toBe(401);
  });

  it('rejects missing or invalid access tokens with 401', async () => {
    const missing = await request(app).get('/api/v1/auth/me');
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('INVALID_TOKEN');
  });

  it('revokes the session on logout', async () => {
    const { agent, res } = await registerUser('Alice', 'alice@example.com');
    const cookie = (res.headers['set-cookie'][0] as string).split(';')[0];

    expect((await agent.post('/api/v1/auth/logout')).status).toBe(204);

    const afterLogout = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(afterLogout.status).toBe(401);
  });
});

describe('Workspace RBAC & tenant isolation', () => {
  it('blocks non-members from reading another workspace (IDOR protection)', async () => {
    const { token: aliceToken } = await registerUser('Alice', 'alice@example.com');
    await registerUser('Bob', 'bob@example.com');
    const bobLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' });
    const bobToken = bobLogin.body.accessToken as string;

    const aliceWorkspaces = await request(app).get('/api/v1/workspaces').set(bearer(aliceToken));
    const workspaceId = aliceWorkspaces.body.data[0].id as string;

    const attack = await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/members`)
      .set(bearer(bobToken));
    expect(attack.status).toBe(403);
    expect(attack.body.error.code).toBe('FORBIDDEN');
  });

  it('enforces the role hierarchy and protects the last owner', async () => {
    const { token: ownerToken } = await registerUser('Owner', 'owner@example.com');
    await registerUser('Viewer', 'viewer@example.com');
    await registerUser('Admin', 'admin@example.com');

    const viewerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'viewer@example.com', password: 'Password123!' });
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'Password123!' });
    const viewerToken = viewerLogin.body.accessToken as string;
    const adminToken = adminLogin.body.accessToken as string;

    const ownerWs = await request(app).get('/api/v1/workspaces').set(bearer(ownerToken));
    const workspaceId = ownerWs.body.data[0].id as string;
    const ownerUser = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });
    const viewerUser = await prisma.user.findUniqueOrThrow({ where: { email: 'viewer@example.com' } });
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@example.com' } });

    await prisma.membership.createMany({
      data: [
        { workspaceId, userId: viewerUser.id, role: 'VIEWER' },
        { workspaceId, userId: adminUser.id, role: 'ADMIN' },
      ],
    });

    // Viewer can read members but cannot change roles.
    expect(
      (await request(app).get(`/api/v1/workspaces/${workspaceId}/members`).set(bearer(viewerToken))).status,
    ).toBe(200);
    const viewerPatch = await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/members/${adminUser.id}`)
      .set(bearer(viewerToken))
      .send({ role: 'MEMBER' });
    expect(viewerPatch.status).toBe(403);

    // Admin can promote a viewer, but cannot manage an owner.
    expect(
      (
        await request(app)
          .patch(`/api/v1/workspaces/${workspaceId}/members/${viewerUser.id}`)
          .set(bearer(adminToken))
          .send({ role: 'MEMBER' })
      ).status,
    ).toBe(200);
    const adminTargetsOwner = await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/members/${ownerUser.id}`)
      .set(bearer(adminToken))
      .send({ role: 'ADMIN' });
    expect(adminTargetsOwner.status).toBe(403);

    // Owner cannot demote themselves if they are the last owner.
    const lastOwner = await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/members/${ownerUser.id}`)
      .set(bearer(ownerToken))
      .send({ role: 'ADMIN' });
    expect(lastOwner.status).toBe(400);
    expect(lastOwner.body.error.code).toBe('LAST_OWNER');
  });
});
