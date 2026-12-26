/**
 * Reproducible HTTP load test for TeamFlow endpoints.
 * Usage: node scripts/load-test.mjs [requestsPerEndpoint] [concurrency]
 * Requires the API + Postgres to be running with seeded demo data.
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.API_URL ?? 'http://localhost:4000';
const EMAIL = process.env.DEMO_EMAIL ?? 'priya@teamflow.dev';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Password123!';
const TOTAL = Number(process.argv[2] ?? 120);
const CONCURRENCY = Number(process.argv[3] ?? 12);

async function json(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 10) / 10;
}

async function runEndpoint(name, url, headers) {
  const latencies = [];
  let errors = 0;
  const start = performance.now();

  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= TOTAL) return;
      const t0 = performance.now();
      try {
        const res = await fetch(`${BASE}${url}`, { headers });
        if (!res.ok) errors++;
        else await res.arrayBuffer();
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSec = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);

  return {
    endpoint: name,
    requests: TOTAL,
    concurrency: CONCURRENCY,
    errors,
    rps: Math.round(TOTAL / elapsedSec),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    maxMs: Math.round(latencies.at(-1) ?? 0),
  };
}

const login = await json(`${BASE}/api/v1/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const headers = { Authorization: `Bearer ${login.accessToken}` };
const projects = await json(`${BASE}/api/v1/projects`, { headers });
const projectId = projects.data[0].id;

const results = [];
for (const [name, url] of [
  ['GET /health', '/health'],
  ['GET /api/v1/projects/:id/tasks', `/api/v1/projects/${projectId}/tasks`],
  ['GET /api/v1/projects/:id/analytics?days=14', `/api/v1/projects/${projectId}/analytics?days=14`],
]) {
  const r = await runEndpoint(name, url, headers);
  results.push(r);
  console.log(`${name.padEnd(48)} p50=${r.p50Ms}ms  p95=${r.p95Ms}ms  p99=${r.p99Ms}ms  rps=${r.rps}  errors=${r.errors}`);
}

const output = {
  timestamp: new Date().toISOString(),
  baseUrl: BASE,
  note: 'Measured against local dev server (tsx watch) + Docker PostgreSQL 16 on Windows',
  results,
};
const outPath = path.resolve('docs/load-test-results.json');
fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n');
console.log(`\nSaved ${outPath}`);
