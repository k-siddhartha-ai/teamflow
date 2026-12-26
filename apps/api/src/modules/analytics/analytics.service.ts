import { Prisma } from '@prisma/client';
import type { TaskStatus } from '@teamflow/shared';
import { prisma } from '../../db/prisma';
import { cached } from '../../utils/cache';

interface BurndownRow {
  day: string;
  completed_points: number;
  completed_tasks: number;
}
interface VelocityRow {
  week: string;
  points: number;
  tasks: number;
}
interface WorkloadRow {
  id: string;
  name: string;
  open_tasks: number;
  open_points: number;
  overdue: number;
}
interface CycleRow {
  avg_hours: number;
  completed: number;
}

export interface AnalyticsResult {
  summary: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    totalPoints: number;
    completedPoints: number;
    overdueTasks: number;
    avgCycleHours: number;
    teamMembers: number;
  };
  statusDistribution: Array<{ status: TaskStatus; tasks: number; points: number }>;
  burndown: Array<{ day: string; remainingPoints: number; idealPoints: number; completedTasks: number }>;
  velocity: Array<{ week: string; points: number; tasks: number }>;
  workload: Array<{ userId: string; name: string; openTasks: number; openPoints: number; overdue: number; overloaded: boolean }>;
  meta: { cache: 'HIT' | 'MISS'; ttlSeconds: number };
}

const CACHE_TTL_MS = 15_000;
const OVERLOAD_POINTS_THRESHOLD = 20;

export async function getAnalytics(
  projectId: string,
  workspaceId: string,
  days: number,
): Promise<AnalyticsResult> {
  const { value, hit } = await cached(
    `analytics:${projectId}:${days}`,
    CACHE_TTL_MS,
    () => computeAnalytics(projectId, workspaceId, days),
  );
  return { ...value, meta: { cache: hit ? 'HIT' : 'MISS', ttlSeconds: CACHE_TTL_MS / 1000 } };
}

async function computeAnalytics(
  projectId: string,
  workspaceId: string,
  days: number,
): Promise<Omit<AnalyticsResult, 'meta'>> {
  const [totals, statusGroups, burndownRows, velocityRows, workloadRows, cycleRows] =
    await Promise.all([
      prisma.task.aggregate({
        where: { projectId },
        _count: { _all: true },
        _sum: { storyPoints: true },
      }),
      prisma.task.groupBy({
        by: ['status'],
        where: { projectId },
        _count: { _all: true },
        _sum: { storyPoints: true },
      }),
      // Cumulative completed points per day from UTC date buckets.
      prisma.$queryRaw<BurndownRow[]>(Prisma.sql`
        WITH day_series AS (
          SELECT generate_series(
            (NOW() AT TIME ZONE 'UTC')::date - (${days - 1}::int),
            (NOW() AT TIME ZONE 'UTC')::date,
            interval '1 day'
          )::date AS day
        )
        SELECT d.day::text AS day,
               COALESCE(SUM(t."storyPoints"), 0)::float AS completed_points,
               COUNT(t.id)::int AS completed_tasks
        FROM day_series d
        LEFT JOIN "Task" t
          ON t."projectId" = ${projectId}
         AND t.status = 'DONE'
         AND (t."updatedAt" AT TIME ZONE 'UTC')::date <= d.day
        GROUP BY d.day
        ORDER BY d.day
      `),
      prisma.$queryRaw<VelocityRow[]>(Prisma.sql`
        SELECT to_char(date_trunc('week', t."updatedAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week,
               COALESCE(SUM(t."storyPoints"), 0)::float AS points,
               COUNT(t.id)::int AS tasks
        FROM "Task" t
        WHERE t."projectId" = ${projectId}
          AND t.status = 'DONE'
          AND t."updatedAt" >= NOW() - (8::int * interval '1 week')
        GROUP BY 1
        ORDER BY 1
      `),
      prisma.$queryRaw<WorkloadRow[]>(Prisma.sql`
        SELECT u.id, u.name,
               COUNT(t.id)::int AS open_tasks,
               COALESCE(SUM(t."storyPoints"), 0)::float AS open_points,
               COUNT(t.id) FILTER (WHERE t."dueDate" < NOW())::int AS overdue
        FROM "User" u
        LEFT JOIN "Task" t
          ON t."assigneeId" = u.id
         AND t."projectId" = ${projectId}
         AND t.status <> 'DONE'
        WHERE EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = u.id AND m."workspaceId" = ${workspaceId})
           OR EXISTS (SELECT 1 FROM "ProjectMember" pm WHERE pm."userId" = u.id AND pm."projectId" = ${projectId})
        GROUP BY u.id, u.name
        ORDER BY open_points DESC, u.name
      `),
      prisma.$queryRaw<CycleRow[]>(Prisma.sql`
        SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (t."updatedAt" - t."createdAt")) / 3600.0), 0)::float AS avg_hours,
               COUNT(t.id)::int AS completed
        FROM "Task" t
        WHERE t."projectId" = ${projectId} AND t.status = 'DONE'
      `),
    ]);

  const totalTasks = totals._count._all;
  const totalPoints = totals._sum.storyPoints ?? 0;
  const completedGroup = statusGroups.find((g) => g.status === 'DONE');
  const completedTasks = completedGroup?._count._all ?? 0;
  const completedPoints = completedGroup?._sum.storyPoints ?? 0;
  const overdueTasks = await prisma.task.count({
    where: { projectId, status: { not: 'DONE' }, dueDate: { lt: new Date() } },
  });

  const burndown = burndownRows.map((row, index) => ({
    day: row.day,
    remainingPoints: Math.max(0, Number(totalPoints) - Number(row.completed_points)),
    idealPoints: Math.max(0, Number(totalPoints) * (1 - index / Math.max(1, days - 1))),
    completedTasks: Number(row.completed_tasks),
  }));

  return {
    summary: {
      totalTasks,
      completedTasks,
      completionRate: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
      totalPoints: Number(totalPoints),
      completedPoints: Number(completedPoints),
      overdueTasks,
      avgCycleHours: Math.round((Number(cycleRows[0]?.avg_hours ?? 0)) * 10) / 10,
      teamMembers: workloadRows.length,
    },
    statusDistribution: statusGroups.map((g) => ({
      status: g.status,
      tasks: g._count._all,
      points: g._sum.storyPoints ?? 0,
    })),
    burndown,
    velocity: velocityRows.map((r) => ({ week: r.week, points: Number(r.points), tasks: Number(r.tasks) })),
    workload: workloadRows.map((r) => ({
      userId: r.id,
      name: r.name,
      openTasks: Number(r.open_tasks),
      openPoints: Number(r.open_points),
      overdue: Number(r.overdue),
      overloaded: Number(r.open_points) > OVERLOAD_POINTS_THRESHOLD,
    })),
  };
}
