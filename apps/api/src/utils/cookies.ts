import type { Response } from 'express';
import { env } from '../config/env';
import { ttlToMs } from './tokens';

export const REFRESH_COOKIE = 'tf_refresh';

const baseOptions = {
  httpOnly: true,
  // Split-domain production deploys (Vercel frontend + separate API host) need
  // SameSite=None so the browser sends the refresh cookie on cross-site requests.
  sameSite: (env.NODE_ENV === 'production' ? 'none' : 'lax') as 'none' | 'lax',
  secure: env.NODE_ENV === 'production',
  path: '/api/v1/auth',
};

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    ...baseOptions,
    maxAge: ttlToMs(env.JWT_REFRESH_TTL),
  });
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, baseOptions);
}
