import type { ApiErrorResponse, AuthResponse } from '@teamflow/shared';

// In local dev this stays relative (Vite proxies /api and /socket.io to :4000).
// In production set VITE_API_URL=https://your-api.onrender.com
export const API_ORIGIN = import.meta.env.VITE_API_URL ?? '';
const API_BASE = `${API_ORIGIN}/api/v1`;
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let body: ApiErrorResponse | null = null;
    try {
      body = (await res.json()) as ApiErrorResponse;
    } catch {
      // Response had no JSON body
    }
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN_ERROR',
      body?.error?.message ?? 'Request failed',
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

let refreshInFlight: Promise<AuthResponse | null> | null = null;

/** Refresh token lives in an httpOnly cookie the browser sends automatically.
 *  Single-flight prevents parallel 401s from rotating the same token family twice. */
export async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return null;
      return (await res.json()) as AuthResponse;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRetry = true,
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
  });

  // Access token expired → transparently refresh once, then retry the request.
  if (res.status === 401 && allowRetry && !path.startsWith('/auth/')) {
    const session = await refreshSession();
    if (session) {
      accessToken = session.accessToken;
      return apiRequest<T>(path, options, false);
    }
    accessToken = null;
  }

  return parseResponse<T>(res);
}

/** Turns API-relative paths (/api/v1/...) into absolute URLs on the deployed API origin. */
export function absoluteApiUrl(url: string): string {
  return url.startsWith('http://') || url.startsWith('https://') ? url : `${API_ORIGIN}${url}`;
}

/** Downloads a protected file with the Bearer token and triggers a browser save/open. */
export async function downloadAuthenticatedFile(url: string, filename: string) {
  const fullUrl = absoluteApiUrl(url);
  let res = await fetch(fullUrl, {
    credentials: 'include',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (res.status === 401) {
    const session = await refreshSession();
    if (session) {
      accessToken = session.accessToken;
      res = await fetch(fullUrl, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    }
  }
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Could not download file');
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.download = filename;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    body: form,
  });
  if (res.status === 401) {
    const session = await refreshSession();
    if (session) {
      accessToken = session.accessToken;
      return uploadFile<T>(path, file);
    }
  }
  return parseResponse<T>(res);
}
