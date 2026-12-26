import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { hasRole, type ProjectDto, type WorkspaceDto, type WorkspaceRole } from '@teamflow/shared';
import {
  ArrowRight,
  BarChart3,
  FolderKanban,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import AppHeader from '../components/AppHeader';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

interface MemberDto {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
}

const roleStyles: Record<WorkspaceRole, string> = {
  OWNER: 'bg-purple-100 text-purple-700',
  ADMIN: 'bg-indigo-100 text-indigo-700',
  MEMBER: 'bg-sky-100 text-sky-700',
  VIEWER: 'bg-slate-100 text-slate-600',
};

const KEY_COLORS = [
  'from-indigo-500 to-violet-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-sky-500 to-blue-500',
  'from-pink-500 to-rose-500',
];

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export default function ProjectsPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<WorkspaceDto | null>(null);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'tasks' | 'progress'>('recent');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setError('');
    try {
      const [wsRes, projRes, memberRes] = await Promise.all([
        apiRequest<{ data: WorkspaceDto[] }>('/workspaces'),
        apiRequest<{ data: ProjectDto[] }>(`/projects?workspaceId=${workspaceId}`),
        apiRequest<{ data: MemberDto[] }>(`/workspaces/${workspaceId}/members`),
      ]);
      setWorkspace(wsRes.data.find((w) => w.id === workspaceId) ?? null);
      setProjects(projRes.data);
      setMembers(memberRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const canCreate = workspace ? hasRole(workspace.role, 'ADMIN') : false;

  const stats = useMemo(
    () => ({
      totalTasks: projects.reduce((sum, p) => sum + p.taskCount, 0),
      doneTasks: projects.reduce((sum, p) => sum + p.doneCount, 0),
      active: projects.filter((p) => p.taskCount > 0 && p.doneCount < p.taskCount).length,
    }),
    [projects],
  );

  const visibleProjects = useMemo(() => {
    const filtered = projects.filter((p) => {
      if (!`${p.name} ${p.key} ${p.description ?? ''}`.toLowerCase().includes(query.toLowerCase())) return false;
      if (statusFilter === 'active' && p.taskCount > 0 && p.doneCount === p.taskCount) return false;
      if (statusFilter === 'completed' && !(p.taskCount > 0 && p.doneCount === p.taskCount)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'tasks') return b.taskCount - a.taskCount;
      if (sort === 'progress') {
        const pa = a.taskCount ? a.doneCount / a.taskCount : 0;
        const pb = b.taskCount ? b.doneCount / b.taskCount : 0;
        return pb - pa;
      }
      return 0;
    });
  }, [projects, query, sort, statusFilter]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!workspaceId) return;
    setError('');
    setCreating(true);
    try {
      const created = await apiRequest<ProjectDto>('/projects', {
        method: 'POST',
        body: JSON.stringify({ workspaceId, name, key, description: description || undefined }),
      });
      setProjects((prev) => [...prev, created]);
      setName('');
      setKey('');
      setDescription('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create project');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader subtitle={workspace?.name ?? 'Projects'} backTo="/" backLabel="Workspaces" />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        {/* Hero banner */}
        <div className="brand-gradient auth-grid relative overflow-hidden rounded-2xl p-7 text-white shadow-lg">
          <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-50 mb-3">
                <FolderKanban className="h-3 w-3" /> {workspace?.name ?? 'Workspace'}
              </span>
              <h2 className="text-3xl font-extrabold tracking-tight">
                Projects <span className="font-medium text-indigo-100">· {user?.name.split(' ')[0]}</span>
              </h2>
              <p className="text-sm text-indigo-100/90 mt-1.5">
                Pick a project to open its live board, analytics, and AI assistant.
                {workspace && (
                  <span className={`badge ml-2 ${roleStyles[workspace.role]}`}>{workspace.role}</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/15 border border-white/20 px-4 py-2.5 backdrop-blur text-center min-w-[78px]">
                <p className="text-xl font-extrabold">{projects.length}</p>
                <p className="text-[9px] uppercase tracking-wide text-indigo-100">Projects</p>
              </div>
              <div className="rounded-xl bg-white/15 border border-white/20 px-4 py-2.5 backdrop-blur text-center min-w-[78px]">
                <p className="text-xl font-extrabold">{stats.totalTasks}</p>
                <p className="text-[9px] uppercase tracking-wide text-indigo-100">Tasks</p>
              </div>
              <div className="rounded-xl bg-white/15 border border-white/20 px-4 py-2.5 backdrop-blur text-center min-w-[78px]">
                <p className="text-xl font-extrabold">{stats.doneTasks}</p>
                <p className="text-[9px] uppercase tracking-wide text-indigo-100">Completed</p>
              </div>
              {canCreate && (
                <button
                  onClick={() => setShowForm((v) => !v)}
                  className="rounded-xl bg-white px-4 py-3 text-xs font-extrabold text-indigo-700 shadow-md transition hover:bg-indigo-50 flex items-center gap-1.5"
                >
                  <Plus className="h-4 w-4" /> New project
                </button>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Create project form */}
        {showForm && canCreate && (
          <form onSubmit={handleCreate} className="surface p-5 animate-fade-up space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Create a new project</h3>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_110px_1fr_auto] items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Project name</label>
                <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="API Platform" className="input-field py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Key</label>
                <input required pattern="[A-Za-z]{2,10}" value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="API" className="input-field py-2 text-center font-mono font-bold uppercase" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Description</label>
                <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this project about?" className="input-field py-2" />
              </div>
              <button disabled={creating} type="submit" className="btn-primary py-2 whitespace-nowrap">
                {creating ? 'Creating…' : 'Create project'}
              </button>
            </div>
          </form>
        )}

        {/* Filter toolbar */}
        <div className="surface flex flex-wrap items-center gap-3 p-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects by name, key, or description…"
              className="input-field py-2 pl-9 text-xs"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 p-1">
            {(['all', 'active', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-[11px] font-semibold capitalize transition ${
                  statusFilter === tab ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 outline-none focus:border-indigo-400"
          >
            <option value="recent">Recently added</option>
            <option value="tasks">Most tasks</option>
            <option value="progress">Highest progress</option>
          </select>
          <span className="text-xs font-semibold text-slate-400 px-1">
            {visibleProjects.length} of {projects.length}
          </span>
        </div>

        {/* Project cards */}
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-56 rounded-xl bg-slate-100 animate-pulse" />)}
          </div>
        ) : visibleProjects.length === 0 ? (
          <div className="surface border-dashed p-14 text-center">
            <FolderKanban className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No projects match your filters</p>
            <p className="text-xs text-slate-400 mt-1">
              {canCreate ? 'Create a new project to get your team started.' : 'Ask an admin to create one.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleProjects.map((project, idx) => {
              const pct = project.taskCount ? Math.round((project.doneCount / project.taskCount) * 100) : 0;
              return (
                <div key={project.id} className="surface surface-hover p-5 flex flex-col">
                  <div className="flex items-start justify-between mb-4">
                    <span className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${KEY_COLORS[idx % KEY_COLORS.length]} text-xs font-extrabold text-white shadow-sm`}>
                      {project.key}
                    </span>
                    <span className={`badge ${pct === 100 && project.taskCount > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {pct === 100 && project.taskCount > 0 ? 'Completed' : 'Active'}
                    </span>
                  </div>

                  <Link to={`/projects/${project.id}/board`} className="group">
                    <h3 className="text-base font-extrabold text-slate-900 group-hover:text-indigo-700 transition">
                      {project.name}
                    </h3>
                  </Link>
                  <p className="text-xs text-slate-500 mt-1.5 line-clamp-2 min-h-[2.25rem] flex-1">
                    {project.description ?? 'No description provided.'}
                  </p>

                  {/* Progress */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-1.5">
                      <span>{project.doneCount} / {project.taskCount} tasks done</span>
                      <span className="text-indigo-600">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${pct === 100 ? 'bg-emerald-500' : 'bg-gradient-to-r from-indigo-500 to-violet-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Team + quick actions */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center">
                      <div className="flex -space-x-2">
                        {members.slice(0, 4).map((m) => (
                          <span
                            key={m.id}
                            title={m.name}
                            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-indigo-500 to-violet-500 text-[9px] font-bold text-white"
                          >
                            {initials(m.name)}
                          </span>
                        ))}
                      </div>
                      <span className="ml-2 flex items-center gap-1 text-[10px] text-slate-400">
                        <Users className="h-3 w-3" /> {members.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Link
                        to={`/projects/${project.id}/analytics`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                        title="Analytics"
                      >
                        <BarChart3 className="h-4 w-4" />
                      </Link>
                      <Link
                        to={`/projects/${project.id}/board?ai=1`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                        title="AI Assistant"
                      >
                        <Sparkles className="h-4 w-4" />
                      </Link>
                      <Link to={`/projects/${project.id}/board`} className="btn-soft ml-1 py-1.5 px-2.5 text-[11px]">
                        Board <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
