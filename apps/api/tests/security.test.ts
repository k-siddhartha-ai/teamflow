import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';

const app = createApp();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Security hardening & observability', () => {
  it('enforces password complexity on registration', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Weak',
      email: 'weak@example.com',
      password: 'alllowercase',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects cross-origin state-changing requests and accepts the configured origin', async () => {
    const blocked = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('INVALID_ORIGIN');

    const allowed = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(allowed.status).toBe(401); // passed origin guard, failed credentials
  });

  it('sets security headers and exposes request metrics', async () => {
    const before = await request(app).get('/metrics');
    expect(before.status).toBe(200);
    expect(before.body).toHaveProperty('requestsTotal');
    expect(before.body).toHaveProperty('activeSockets');

    const health = await request(app).get('/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['referrer-policy']).toBe('no-referrer');

    const after = await request(app).get('/metrics');
    expect(after.body.requestsTotal).toBeGreaterThan(before.body.requestsTotal);
  });
});
