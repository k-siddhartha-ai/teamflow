import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TASK_STATUSES, type TaskStatus, type WorkspaceRole } from '@teamflow/shared';
import { BarChart3, Clock, Sparkles, Target, Users } from 'lucide-react';
import AppHeader from '../components/AppHeader';
import { ApiError, apiRequest } from '../lib/api';

interface AnalyticsData {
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
  workload: Array<{
    userId: string;
    name: string;
    openTasks: number;
    openPoints: number;
    overdue: number;
    overloaded: boolean;
  }>;
  meta: { cache: 'HIT' | 'MISS'; ttlSeconds: number };
}

interface ProjectInfo {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  role: WorkspaceRole;
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

const COLORS = ['#94a3b8', '#6366f1', '#f59e0b', '#10b981'];

export default function AnalyticsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [days, setDays] = useState(14);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    apiRequest<{ project: ProjectInfo }>(`/projects/${projectId}`)
      .then((res) => setProject(res.project))
      .catch(() => {});
  }, [projectId]);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<AnalyticsData>(`/projects/${projectId}/analytics?days=${days}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [projectId, days]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        subtitle={project ? `${project.key} · Analytics` : 'Analytics'}
        backTo={projectId ? `/projects/${projectId}/board` : '/'}
        backLabel="Board"
        projectId={projectId}
      />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <BarChart3 className="h-6 w-6 text-brand-600" /> Project Analytics
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Aggregated from PostgreSQL · cached 15s ·{' '}
              {data && (
                <span
                  className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                    data.meta.cache === 'HIT'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  CACHE {data.meta.cache}
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {projectId && (
              <Link
                to={`/projects/${projectId}/board?ai=1`}
                className="flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-100"
              >
                <Sparkles className="h-3.5 w-3.5" /> AI Assistant
              </Link>
            )}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            {[7, 14, 30].map((option) => (
              <button
                key={option}
                onClick={() => setDays(option)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  days === option ? 'bg-brand-600 text-white' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                {option} days
              </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading && !data ? (
          <p className="text-sm text-slate-500">Computing analytics…</p>
        ) : data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard icon={<Target className="h-4 w-4" />} label="Completion rate" value={`${data.summary.completionRate}%`} sub={`${data.summary.completedTasks} / ${data.summary.totalTasks} tasks`} />
              <KpiCard icon={<BarChart3 className="h-4 w-4" />} label="Story points done" value={`${data.summary.completedPoints} / ${data.summary.totalPoints}`} sub="completed vs total" />
              <KpiCard icon={<Clock className="h-4 w-4" />} label="Avg cycle time" value={`${data.summary.avgCycleHours} h`} sub="created → done" />
              <KpiCard icon={<Users className="h-4 w-4" />} label="Team workload" value={`${data.summary.teamMembers}`} sub={`${data.summary.overdueTasks} overdue tasks`} />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard title="Burndown" subtitle="Remaining story points vs ideal pace">
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={data.burndown} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="remainingPoints" name="Remaining" stroke="#4f46e5" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="idealPoints" name="Ideal" stroke="#94a3b8" strokeDasharray="5 5" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Weekly velocity" subtitle="Story points completed per week">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={data.velocity} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="week" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="points" name="Points" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Status distribution" subtitle="Task count by column">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={data.statusDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="status" tickFormatter={(v: string) => STATUS_LABELS[v as TaskStatus] ?? v} fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="tasks" name="Tasks" radius={[4, 4, 0, 0]}>
                      {data.statusDistribution.map((entry, index) => (
                        <Cell key={entry.status} fill={COLORS[TASK_STATUSES.indexOf(entry.status)] ?? COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Workload by assignee" subtitle="Open story points (>20 = overloaded)">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={data.workload} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" fontSize={11} />
                    <YAxis dataKey="name" type="category" width={90} fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="openPoints" name="Open points" radius={[0, 4, 4, 0]}>
                      {data.workload.map((entry) => (
                        <Cell key={entry.userId} fill={entry.overloaded ? '#ef4444' : '#6366f1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function KpiCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="surface surface-hover p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          {icon}
        </span>
      </div>
      <p className="text-2xl font-extrabold tracking-tight text-slate-900">{value}</p>
      <p className="text-xs text-slate-400 mt-1">{sub}</p>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="surface p-5">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      <p className="text-xs text-slate-400 mb-4">{subtitle}</p>
      {children}
    </section>
  );
}
