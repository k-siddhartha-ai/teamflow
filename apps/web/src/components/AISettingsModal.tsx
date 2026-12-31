import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound, Loader2, Search, Sparkles, X } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';

interface Status {
  aiConnected: boolean;
  searchConnected: boolean;
  aiProvider: string;
  runtimeConfigured: boolean;
}

const PROVIDER_PRESETS = [
  { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-2.0-flash', imageModel: 'imagen-3.0-generate-002' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', imageModel: 'dall-e-3' },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', imageModel: '' },
  { name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', imageModel: '' },
];

export default function AISettingsModal({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiImageModel, setAiImageModel] = useState('');
  const [searchApiKey, setSearchApiKey] = useState('');
  const [searchApiUrl, setSearchApiUrl] = useState('https://google.serper.dev/search');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiRequest<Status>('/ai/settings/status').then(setStatus).catch(() => {});
  }, []);

  function applyPreset(preset: (typeof PROVIDER_PRESETS)[number]) {
    setAiBaseUrl(preset.baseUrl);
    setAiModel(preset.model);
    setAiImageModel(preset.imageModel);
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (import.meta.env.PROD) {
      setError('Cloud deployment uses server-managed keys. Live AI & Search are already connected.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<Status>('/ai/settings', {
        method: 'POST',
        body: JSON.stringify({
          ...(aiApiKey.trim() ? { aiApiKey: aiApiKey.trim() } : {}),
          ...(aiBaseUrl.trim() ? { aiBaseUrl: aiBaseUrl.trim() } : {}),
          ...(aiModel.trim() ? { aiModel: aiModel.trim() } : {}),
          ...(aiImageModel.trim() ? { aiImageModel: aiImageModel.trim() } : {}),
          ...(searchApiKey.trim() ? { searchApiKey: searchApiKey.trim() } : {}),
          ...(searchApiUrl.trim() ? { searchApiUrl: searchApiUrl.trim() } : {}),
        }),
      });
      setStatus(res);
      setAiApiKey('');
      setSearchApiKey('');
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      onSaved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save settings');
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<Status>('/ai/settings', { method: 'DELETE' });
      setStatus(res);
      onSaved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not clear settings');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto scrollbar-thin rounded-2xl bg-white shadow-2xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 to-violet-50/50 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <span className="brand-gradient rounded-xl p-2.5 text-white shadow-sm"><KeyRound className="h-5 w-5" /></span>
            <div>
              <h3 className="text-base font-extrabold">Connect Live AI & Search</h3>
              <p className="text-[11px] text-slate-500">
                {import.meta.env.PROD
                  ? 'Cloud keys configured by administrator · live AI & search active · admin only'
                  : 'Local dev keys · persist across restarts · admin only'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={save} className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700"><Sparkles className="h-3.5 w-3.5 text-indigo-600" /> LLM</div>
              <p className={`text-[10px] font-semibold mt-1 ${status?.aiConnected ? 'text-emerald-600' : 'text-slate-400'}`}>
                {status?.aiConnected ? `Connected · ${status.aiProvider}` : 'Free tier active'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700"><Search className="h-3.5 w-3.5 text-sky-600" /> Live Search</div>
              <p className={`text-[10px] font-semibold mt-1 ${status?.searchConnected ? 'text-emerald-600' : 'text-slate-400'}`}>
                {status?.searchConnected ? 'Connected · real-time web' : 'Not configured'}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-slate-700 mb-2">Quick provider presets</p>
            <div className="flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-indigo-700 uppercase tracking-wide">AI API (OpenAI-compatible)</p>
            <input type="password" value={aiApiKey} onChange={(e) => setAiApiKey(e.target.value)} placeholder="Paste API key (sk-... or AIza...)" className="input-field text-xs" />
            <div className="grid grid-cols-2 gap-3">
              <input value={aiBaseUrl} onChange={(e) => setAiBaseUrl(e.target.value)} placeholder="Base URL" className="input-field text-xs" />
              <input value={aiModel} onChange={(e) => setAiModel(e.target.value)} placeholder="Model (e.g. gemini-2.0-flash)" className="input-field text-xs" />
            </div>
            <input value={aiImageModel} onChange={(e) => setAiImageModel(e.target.value)} placeholder="Image model (optional, e.g. dall-e-3)" className="input-field text-xs" />
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold text-sky-700 uppercase tracking-wide">Live Web Search (Serper-compatible)</p>
            <input value={searchApiUrl} onChange={(e) => setSearchApiUrl(e.target.value)} placeholder="https://google.serper.dev/search" className="input-field text-xs" />
            <input type="password" value={searchApiKey} onChange={(e) => setSearchApiKey(e.target.value)} placeholder="Search API key (optional)" className="input-field text-xs" />
          </div>

          {error && <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{error}</p>}

          <div className="flex items-center justify-between pt-1">
            <button type="button" onClick={() => void clear()} disabled={busy} className="text-xs font-semibold text-rose-600 hover:underline">
              Clear runtime keys
            </button>
            <div className="flex items-center gap-2">
              {saved && <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Saved</span>}
              <button type="submit" disabled={busy} className="btn-primary text-xs py-2">
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save & Connect
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Google Gemini offers a free API key at aistudio.google.com; Serper offers free Google Search credits. Keys are stored in a gitignored local dev file (mode 0600), redacted from logs, and never exposed to the browser; use environment secrets in production.
          </p>
        </form>
      </div>
    </div>
  );
}
