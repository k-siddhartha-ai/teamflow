import { AppError } from '../../middleware/error';

const windows = new Map<string, number[]>();

/** Sliding-window per-user guard for AI endpoints (cost & abuse control). */
export function checkAiRateLimit(userId: string, max = 12, windowMs = 60_000) {
  const now = Date.now();
  const hits = (windows.get(userId) ?? []).filter((timestamp) => now - timestamp < windowMs);
  if (hits.length >= max) {
    throw new AppError(429, 'AI_RATE_LIMITED', 'AI rate limit reached. Please try again shortly.');
  }
  hits.push(now);
  windows.set(userId, hits);
}

export function resetAiRateLimit() {
  windows.clear();
}
