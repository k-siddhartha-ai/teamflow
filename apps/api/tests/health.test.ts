import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';

const app = createApp();

describe('Health endpoint', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns 200 when the database is reachable', async () => {
    (jest.spyOn(prisma, '$queryRaw') as unknown as jest.SpyInstance).mockResolvedValueOnce([]);

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns 503 when the database is unreachable', async () => {
    (jest.spyOn(prisma, '$queryRaw') as unknown as jest.SpyInstance).mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
  });

  it('returns a structured 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBeDefined();
  });
});
