# TeamFlow — Performance & Query Design

## 1. Indexes (migration `perf_indexes`)

| Index | Query pattern it serves |
|---|---|
| `Task(projectId, status, position)` | Board column fetch & drag-and-drop ordering |
| `Task(projectId, status, updatedAt)` | Burndown / velocity date aggregations |
| `Task(projectId, dueDate)` | Overdue task counts & workload |
| `Task(assigneeId, status)` | Tasks assigned to a user |
| `ActivityLog(projectId, createdAt)` | Per-project activity timeline |
| `Membership(workspaceId, role)` | Role checks & owner-count enforcement |

## 2. Analytics query strategy

`GET /api/v1/projects/:id/analytics?days=14` executes **6 independent queries in parallel** (`Promise.all`) — a Prisma `aggregate`, a `groupBy`, and 4 parameterized SQL aggregations (`generate_series` burndown, weekly velocity, workload join, cycle time). There are **no N+1 queries**: all grouping, date bucketing, and counting happen inside PostgreSQL.

## 3. Caching

- In-memory TTL cache (`apps/api/src/utils/cache.ts`), 15 seconds for analytics.
- Caches the **in-flight promise**, not just the result → prevents cache stampede when many clients hit a cold key simultaneously.
- Every task mutation calls `invalidateCache('analytics:<projectId>')` so charts never show stale data.
- Responses include `meta.cache: "HIT" | "MISS"` for observability.
- **Tradeoff:** in-memory caching is per-instance. For horizontal scaling (multiple API replicas), swap to Redis with the same interface.

## 4. Query plans (`EXPLAIN ANALYZE`)

With the small seeded dataset (8 tasks), PostgreSQL's planner correctly chooses sequential scans because the table fits in a single page. Forcing `SET enable_seqscan = off` verifies the composite index is usable:

```
Index Scan using "Task_projectId_status_position_idx" on "Task"
  Index Cond: (("projectId" = $0) AND (status = 'TODO'))
  Execution Time: 0.197 ms
```

```
Index Scan using "Task_projectId_dueDate_idx" on "Task"
  Index Cond: ("projectId" = $0)
  Execution Time: 0.329 ms
```

Reproduce locally:
```powershell
Get-Content docs/explain.sql | docker exec -i teamflow-postgres psql -U teamflow -d teamflow
```

## 5. Load test (measured, not estimated)

Command: `node scripts/load-test.mjs 120 12` (120 requests per endpoint, 12 concurrent workers, local dev server + Docker PostgreSQL 16).

| Endpoint | p50 | p95 | p99 | RPS | Errors |
|---|---:|---:|---:|---:|---:|
| `GET /health` | 16.0 ms | 46.8 ms | 77.3 ms | 555 | 0 |
| `GET /api/v1/projects/:id/tasks` | 46.1 ms | 86.6 ms | 112.9 ms | 239 | 0 |
| `GET /api/v1/projects/:id/analytics?days=14` | 34.3 ms | 59.0 ms | 61.8 ms | 327 | 0 |

Raw results are saved in `docs/load-test-results.json`.

> **Honest caveat:** these numbers come from a development server (`tsx watch`) and a small dataset. Production builds on Render with a dedicated Postgres instance will differ — re-run the script against your deployed API before quoting production numbers on a resume.

## 6. Frontend performance

- Analytics page is `React.lazy`-loaded so Recharts (~113 kB gzip) is not in the initial board bundle.
- Initial JS bundle: **110 kB gzip**; analytics chunk: **113 kB gzip**.
- Board mutations use optimistic UI updates; the server response reconciles authoritative fractional positions.
