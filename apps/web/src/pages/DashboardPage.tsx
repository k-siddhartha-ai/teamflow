import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasRole, WORKSPACE_ROLES, type WorkspaceDto, type WorkspaceRole } from '@teamflow/shared';
import { ArrowRight, FolderKanban, ShieldCheck, Sparkles, Users, Workflow } from 'lucide-react';
import AppHeader from '../components/AppHeader';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../lib/api';

interface MemberDto {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

const roleStyles: Record<WorkspaceRole, string> = {
  OWNER: 'bg-purple-100 text-purple-700',
  ADMIN: 'bg-indigo-100 text-indigo-700',
  MEMBER: 'bg-sky-100 text-sky-700',
  VIEWER: 'bg-slate-100 text-slate-600',
};

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadWorkspaces = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: WorkspaceDto[] }>('/workspaces');
      setWorkspaces(res.data);
      setSelectedId((current) => current ?? res.data[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load workspaces');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setError('');
    apiRequest<{ data: MemberDto[] }>(`/workspaces/${selectedId}/members`)
      .then((res) => active && setMembers(res.data))
      .catch((err) => active && setError(err instanceof ApiError ? err.message : 'Failed to load members'));
    return () => {
      active = false;
    };
  }, [selectedId]);

  const activeWorkspace = workspaces.find((w) => w.id === selectedId);
  const canManageMembers = activeWorkspace ? hasRole(activeWorkspace.role, 'ADMIN') : false;

  async function changeRole(memberId: string, role: WorkspaceRole) {
    if (!selectedId) return;
    setError('');
    try {
      await apiRequest(`/workspaces/${selectedId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role } : m)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update role');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader subtitle="Workspaces" />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        {/* Welcome hero */}
        <div className="brand-gradient auth-grid relative overflow-hidden rounded-2xl p-7 text-white shadow-lg">
          <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                Your command center
              </p>
              <h2 className="text-2xl font-extrabold mt-1">Welcome back, {user?.name.split(' ')[0]} 👋</h2>
              <p className="text-sm text-indigo-100/90 mt-1">
                Manage projects, collaborate live, and ship with confidence.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/15 border border-white/20 px-4 py-3 backdrop-blur-sm text-center">
                <p className="text-2xl font-extrabold">{workspaces.length}</p>
                <p className="text-[10px] uppercase tracking-wide text-indigo-100">Workspaces</p>
              </div>
              <div className="rounded-xl bg-white/15 border border-white/20 px-4 py-3 backdrop-blur-sm text-center">
                <p className="text-2xl font-extrabold">{members.length || '—'}</p>
                <p className="text-[10px] uppercase tracking-wide text-indigo-100">Team members</p>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-[280px_1fr]">
          <aside className="surface p-4 h-fit">
            <div className="flex items-center justify-between mb-3 px-1">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Workspaces</h3>
              <Workflow className="h-4 w-4 text-indigo-500" />
            </div>
            {loading ? (
              <p className="text-xs text-slate-400 px-1">Loading…</p>
            ) : (
              <div className="space-y-2">
                {workspaces.map((workspace) => (
                  <button
                    key={workspace.id}
                    onClick={() => setSelectedId(workspace.id)}
                    className={`w-full text-left rounded-xl border p-3 transition ${
                      workspace.id === selectedId
                        ? 'border-indigo-300 bg-indigo-50/70 shadow-sm'
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg brand-gradient text-xs font-extrabold text-white">
                        {workspace.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800 truncate">{workspace.name}</p>
                        <span className={`badge mt-1 ${roleStyles[workspace.role]}`}>{workspace.role}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>

          <section className="space-y-6">
            {activeWorkspace && (
              <div className="surface p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl brand-gradient text-xl font-extrabold text-white shadow-sm">
                    {activeWorkspace.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">{activeWorkspace.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Your role: <span className={`badge ml-1 ${roleStyles[activeWorkspace.role]}`}>{activeWorkspace.role}</span>
                    </p>
                  </div>
                </div>
                <Link to={`/workspaces/${activeWorkspace.id}/projects`} className="btn-primary">
                  <FolderKanban className="h-4 w-4" /> Open projects <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}

            <div className="surface p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Users className="h-4 w-4 text-indigo-600" /> Team members ({members.length})
                </h3>
                {canManageMembers && (
                  <span className="badge bg-emerald-100 text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> You can manage roles
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {members.map((member) => (
                  <div key={member.id} className="flex items-center justify-between py-3 gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-xs font-bold text-white">
                        {initials(member.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{member.name}</p>
                        <p className="text-xs text-slate-400 truncate">{member.email}</p>
                      </div>
                    </div>
                    {canManageMembers ? (
                      <select
                        value={member.role}
                        onChange={(e) => void changeRole(member.id, e.target.value as WorkspaceRole)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-indigo-400"
                      >
                        {WORKSPACE_ROLES.map((role) => <option key={role}>{role}</option>)}
                      </select>
                    ) : (
                      <span className={`badge ${roleStyles[member.role]}`}>{member.role}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="surface p-6 bg-gradient-to-br from-white to-indigo-50/40">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-3">
                <Sparkles className="h-4 w-4 text-violet-600" /> Role-based permissions (server enforced)
              </h3>
              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-purple-100 bg-purple-50/60 p-3"><strong className="text-purple-700">OWNER</strong> — full control & manage owners</div>
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3"><strong className="text-indigo-700">ADMIN</strong> — create projects & manage members</div>
                <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-3"><strong className="text-sky-700">MEMBER</strong> — edit tasks, chat, comment & upload</div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><strong className="text-slate-600">VIEWER</strong> — read-only access & analytics</div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
