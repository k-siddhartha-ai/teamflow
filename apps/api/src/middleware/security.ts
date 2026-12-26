import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from './error';

const allowedOrigins = new Set(env.WEB_ORIGIN.split(',').map((origin) => origin.trim()));

/** CSRF defense in depth: reject cross-origin state-changing requests carrying an Origin header. */
export const originGuard: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.header('origin');
  if (origin && !allowedOrigins.has(origin)) {
    return next(new AppError(403, 'INVALID_ORIGIN', 'Request origin is not allowed'));
  }
  return next();
};
