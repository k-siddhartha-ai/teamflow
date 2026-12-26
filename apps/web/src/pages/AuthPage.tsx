import { useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

const DEMO_ROLES = [
  { label: 'Owner', email: 'priya@teamflow.dev', color: 'bg-purple-100 text-purple-700', cap: 'Full control' },
  { label: 'Admin', email: 'sam@teamflow.dev', color: 'bg-indigo-100 text-indigo-700', cap: 'Manage team' },
  { label: 'Member', email: 'alex@teamflow.dev', color: 'bg-sky-100 text-sky-700', cap: 'Edit & collaborate' },
  { label: 'Viewer', email: 'jordan@teamflow.dev', color: 'bg-slate-100 text-slate-600', cap: 'Read-only' },
];

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(email, password);
      else await register(name, email, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('Password123!');
    setError('');
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.08fr_1fr] bg-white">
      {/* Branded product showcase */}
      <div className="brand-gradient auth-grid relative hidden lg:flex flex-col justify-between p-12 text-white overflow-hidden">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-fuchsia-400/25 blur-3xl animate-pulse" />
        <div className="absolute -left-24 bottom-10 h-80 w-80 rounded-full bg-sky-400/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="rounded-xl bg-white/15 p-2.5 backdrop-blur border border-white/25 shadow-lg">
            <Workflow className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">TeamFlow</h1>
            <p className="text-xs text-indigo-100">AI-Powered Project Management</p>
          </div>
        </div>

        <div className="relative max-w-lg space-y-7">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-50 mb-5 backdrop-blur">
              <Sparkles className="h-3 w-3" /> Built for modern engineering teams
            </span>
            <h2 className="text-5xl font-extrabold leading-[1.08] tracking-tight">
              Ship projects faster, together.
            </h2>
            <p className="mt-4 text-indigo-100/90 text-sm leading-relaxed max-w-md">
              One workspace for live Kanban boards, WhatsApp-style team chat, intelligent analytics, and AI-assisted delivery.
            </p>
          </div>

          {/* Live product preview mockup */}
          <div className="rounded-2xl border border-white/25 bg-white/10 backdrop-blur-md p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse" />
                Mobile App v3 · Live board
              </div>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">4 online</span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-white/12 border border-white/15 p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-indigo-100 mb-2">To Do</p>
                <div className="rounded-lg bg-white/95 p-2 text-slate-800 shadow-sm mb-1.5">
                  <p className="text-[10px] font-bold leading-tight">Check UI/UX of v3</p>
                  <span className="mt-1.5 inline-block rounded bg-sky-100 px-1.5 py-0.5 text-[8px] font-bold text-sky-700">MEDIUM</span>
                </div>
                <div className="rounded-lg bg-white/95 p-2 text-slate-800 shadow-sm">
                  <p className="text-[10px] font-bold leading-tight">Fix API bugs</p>
                  <span className="mt-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">HIGH</span>
                </div>
              </div>
              <div className="rounded-xl bg-white/12 border border-white/15 p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-indigo-100 mb-2">In Progress</p>
                <div className="rounded-lg bg-white/95 p-2 text-slate-800 shadow-sm">
                  <p className="text-[10px] font-bold leading-tight">JWT auth flow</p>
                  <span className="mt-1.5 inline-block rounded bg-rose-100 px-1.5 py-0.5 text-[8px] font-bold text-rose-700">URGENT</span>
                </div>
              </div>
              <div className="rounded-xl bg-white/12 border border-white/15 p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-indigo-100 mb-2">Team chat</p>
                <div className="rounded-lg bg-white/95 p-2 text-slate-700 shadow-sm text-[9px] leading-snug">
                  Sam: <span className="text-indigo-700 font-semibold">AI summary posted ✓✓</span>
                </div>
                <div className="mt-2 flex items-center gap-1 text-[9px] text-indigo-100">
                  <span className="flex gap-0.5">
                    <span className="typing-dot h-1 w-1 rounded-full bg-white" />
                    <span className="typing-dot h-1 w-1 rounded-full bg-white" />
                    <span className="typing-dot h-1 w-1 rounded-full bg-white" />
                  </span>
                  Alex is typing…
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            {[
              { value: '< 90ms', label: 'p95 latency' },
              { value: '92%', label: 'test coverage' },
              { value: '0', label: 'audit issues' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl bg-white/10 border border-white/15 py-2.5 backdrop-blur-sm">
                <p className="text-lg font-extrabold">{stat.value}</p>
                <p className="text-[10px] text-indigo-100/80">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-indigo-200/85">
          TypeScript · React · Node.js · PostgreSQL · Prisma · Socket.IO · AI
        </p>
      </div>

      {/* Auth form */}
      <div className="flex items-center justify-center px-6 py-10 bg-gradient-to-b from-slate-50 to-indigo-50/40">
        <div className="w-full max-w-md animate-fade-up">
          <div className="flex items-center gap-3 mb-8 lg:hidden">
            <div className="brand-gradient rounded-xl p-2.5 text-white shadow-sm">
              <Workflow className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">TeamFlow</h1>
              <p className="text-sm text-slate-500">AI-Powered Project Management</p>
            </div>
          </div>

          <div className="surface p-8 shadow-[0_16px_48px_rgba(79,70,229,0.08)]">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                  {mode === 'login' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {mode === 'login' ? 'Sign in to your workspace to continue.' : 'Start collaborating with your team in seconds.'}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <LockKeyhole className="h-5 w-5" />
              </span>
            </div>

            <div className="flex rounded-lg bg-slate-100 p-1 mb-6">
              {(['login', 'register'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setMode(tab);
                    setError('');
                  }}
                  className={`flex-1 rounded-md py-2 text-sm font-semibold transition ${
                    mode === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab === 'login' ? 'Sign in' : 'Create account'}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5" htmlFor="name">Full name</label>
                  <input id="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Nair" className="input-field" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5" htmlFor="email">Email</label>
                <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5" htmlFor="password">Password</label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input-field pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {mode === 'register' && (
                  <p className="text-[11px] text-slate-400 mt-1">At least 8 chars with uppercase, lowercase and a number.</p>
                )}
              </div>

              {error && (
                <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2.5 text-sm text-rose-700 animate-fade-up">{error}</p>
              )}

              <button type="submit" disabled={busy} className="btn-primary w-full">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <div className="mt-7 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold text-slate-800">Explore live demo by role</p>
                <span className="text-[10px] text-slate-400">One click</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ROLES.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    onClick={() => fillDemo(demo.email)}
                    className="group flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/60"
                  >
                    <div>
                      <span className={`badge ${demo.color}`}>{demo.label}</span>
                      <p className="text-[10px] text-slate-400 mt-1">{demo.cap}</p>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-slate-300 group-hover:text-indigo-500 transition" />
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-3 text-center">
                Demo password: <code className="font-mono text-slate-600">Password123!</code>
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-center gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> JWT + RBAC</span>
            <span className="flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5 text-indigo-500" /> Live chat</span>
            <span className="flex items-center gap-1"><BarChart3 className="h-3.5 w-3.5 text-amber-500" /> Analytics</span>
            <span className="flex items-center gap-1"><Activity className="h-3.5 w-3.5 text-rose-500" /> Real-time</span>
          </div>
        </div>
      </div>
    </div>
  );
}
