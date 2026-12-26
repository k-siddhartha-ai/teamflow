-- Query plans for the two hottest read paths (run with psql against the dev DB).
-- Board column query: uses idx_Task_projectId_status_position_idx
EXPLAIN ANALYZE
SELECT id, title, position
FROM "Task"
WHERE "projectId" = (SELECT id FROM "Project" LIMIT 1)
  AND status = 'TODO'
ORDER BY position;

-- Analytics workload query: uses Task assignee/project indexes and Membership indexes
EXPLAIN ANALYZE
SELECT u.id, u.name,
       COUNT(t.id)::int AS open_tasks,
       COALESCE(SUM(t."storyPoints"), 0)::float AS open_points
FROM "User" u
LEFT JOIN "Task" t
  ON t."assigneeId" = u.id
 AND t."projectId" = (SELECT id FROM "Project" LIMIT 1)
 AND t.status <> 'DONE'
GROUP BY u.id, u.name;
