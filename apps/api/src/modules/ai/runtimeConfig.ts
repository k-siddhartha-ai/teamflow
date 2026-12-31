import fs from 'node:fs';
import path from 'node:path';
import { env } from '../../config/env';

interface RuntimeSettings {
  aiApiKey?: string;
  aiBaseUrl?: string;
  aiModel?: string;
  aiImageModel?: string;
  searchApiUrl?: string;
  searchApiKey?: string;
}

// Local development convenience: keys persist across hot-reloads/restarts in a gitignored file.
// Production should inject secrets via environment variables / a secret manager instead.
const SETTINGS_FILE = path.resolve(__dirname, '../../../.ai-runtime.json');

function loadSettings(): RuntimeSettings {
  // On Vercel, secrets live in server environment variables. Never load a bundled
  // local .ai-runtime.json (wrong provider/base URL could override env config).
  if (env.NODE_ENV === 'test' || process.env.VERCEL) return {};
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) as RuntimeSettings;
    }
  } catch {
    // Ignore malformed local settings
  }
  return {};
}

function saveSettings(next: RuntimeSettings) {
  if (env.NODE_ENV === 'test' || process.env.VERCEL) return;
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next), { mode: 0o600 });
  } catch {
    // Best-effort local persistence
  }
}

let settings: RuntimeSettings = loadSettings();

export function setRuntimeSettings(next: RuntimeSettings) {
  settings = {
    ...settings,
    ...(next.aiApiKey !== undefined ? { aiApiKey: next.aiApiKey.trim() || undefined } : {}),
    ...(next.aiBaseUrl !== undefined ? { aiBaseUrl: next.aiBaseUrl.trim() || undefined } : {}),
    ...(next.aiModel !== undefined ? { aiModel: next.aiModel.trim() || undefined } : {}),
    ...(next.aiImageModel !== undefined ? { aiImageModel: next.aiImageModel.trim() || undefined } : {}),
    ...(next.searchApiUrl !== undefined ? { searchApiUrl: next.searchApiUrl.trim() || undefined } : {}),
    ...(next.searchApiKey !== undefined ? { searchApiKey: next.searchApiKey.trim() || undefined } : {}),
  };
  saveSettings(settings);
}

export function clearRuntimeSettings() {
  settings = {};
  saveSettings({});
}

export function getEffectiveAiConfig() {
  return {
    aiApiKey: settings.aiApiKey || env.AI_API_KEY || '',
    aiBaseUrl: settings.aiBaseUrl || env.AI_BASE_URL,
    aiModel: settings.aiModel || env.AI_MODEL,
    aiImageModel: settings.aiImageModel || env.AI_IMAGE_MODEL,
    searchApiUrl:
      settings.searchApiUrl ||
      env.SEARCH_API_URL ||
      (settings.searchApiKey ? 'https://google.serper.dev/search' : ''),
    searchApiKey: settings.searchApiKey || env.SEARCH_API_KEY || '',
    freeBaseUrl: env.AI_FREE_BASE_URL,
    freeModel: env.AI_FREE_MODEL,
    freeImageUrl: env.AI_IMAGE_FREE_URL,
    runtimeConfigured: Boolean(settings.aiApiKey || settings.searchApiKey),
  };
}
