import type { RequestHandler } from 'express';
import { logger } from '../config/logger';

interface Metrics {
  requestsTotal: number;
  byStatus: { '2xx': number; '4xx': number; '5xx': number };
  totalLatencyMs: number;
}

const metrics: Metrics = {
  requestsTotal: 0,
  byStatus: { '2xx': 0, '4xx': 0, '5xx': 0 },
  totalLatencyMs: 0,
};

let activeSocketsProvider: () => number = () => 0;

export function setActiveSocketsProvider(provider: () => number) {
  activeSocketsProvider = provider;
}

export const requestMetrics: RequestHandler = (req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - started;
    metrics.requestsTotal += 1;
    metrics.totalLatencyMs += durationMs;
    const bucket = res.statusCode < 400 ? '2xx' : res.statusCode < 500 ? '4xx' : '5xx';
    metrics.byStatus[bucket] += 1;
    logger.debug(
      { method: req.method, path: req.path, status: res.statusCode, durationMs, requestId: req.id },
      'request',
    );
  });
  next();
};

export function getMetrics() {
  return {
    requestsTotal: metrics.requestsTotal,
    byStatus: { ...metrics.byStatus },
    avgLatencyMs:
      metrics.requestsTotal === 0 ? 0 : Math.round((metrics.totalLatencyMs / metrics.requestsTotal) * 10) / 10,
    activeSockets: activeSocketsProvider(),
    uptimeSeconds: Math.round(process.uptime()),
    memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
  };
}
