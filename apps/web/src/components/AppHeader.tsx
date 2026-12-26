import { Link } from 'react-router-dom';
import { ArrowLeft, BarChart3, LayoutGrid, LogOut, Workflow } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';

interface AppHeaderProps {
  subtitle: string;
  backTo?: string;
  backLabel?: string;
  projectId?: string;
}

export default function AppHeader({ subtitle, backTo, backLabel, projectId }: AppHeaderProps) {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1600px] px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {backTo && (
            <Link to={backTo} className="btn-soft shrink-0">
              <ArrowLeft className="h-3.5 w-3.5" /> {backLabel ?? 'Back'}
            </Link>
          )}
          <Link to="/" className="flex items-center gap-3 shrink-0">
            <div className="brand-gradient rounded-xl p-2 text-white shadow-sm">
              <Workflow className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg leading-tight tracking-tight">TeamFlow</h1>
              <p className="text-[11px] text-slate-500 truncate max-w-[240px]">{subtitle}</p>
            </div>
          </Link>
          {projectId && (
            <nav className="hidden md:flex items-center gap-1 ml-3 pl-3 border-l border-slate-200">
              <Link
                to={`/projects/${projectId}/board`}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Board
              </Link>
              <Link
                to={`/projects/${projectId}/analytics`}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <BarChart3 className="h-3.5 w-3.5" /> Analytics
              </Link>
            </nav>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-bold text-white shadow-sm">
              {(user?.name ?? 'U').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
            </span>
            <div className="text-right">
              <p className="text-xs font-bold leading-tight">{user?.name}</p>
              <p className="text-[10px] text-slate-400">{user?.email}</p>
            </div>
          </div>
          <NotificationBell />
          <button onClick={() => void logout()} className="btn-soft">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
