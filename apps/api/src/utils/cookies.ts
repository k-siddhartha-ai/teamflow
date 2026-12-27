import type { Response } from 'express';
import { env } from '../config/env';
import { ttlToMs } from './tokens';

export const REFRESH_COOKIE = 'tf_refresh';

const origins = env.WEB_ORIGIN.split(',').map((o) => o.trim());
const crossSite =
  env.NODE_ENV === 'production' ||
  (env.NODE_ENV !== 'test' &&
    origins.some((o) => !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)));

const baseOptions = {
  httpOnly: true,
  // Split-domain deploys (Vercel frontend + tunnel/Render API) need
  // SameSite=None; Secure so browsers send the refresh cookie cross-site.
  sameSite: (crossSite ? 'none' : 'lax') as 'none' | 'lax',
  secure: crossSite,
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
