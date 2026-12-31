import serverless from 'serverless-http';
import { createApp } from '../apps/api/src/app';

// Single-origin serverless Express API for Vercel (REST + auth + AI).
// Real-time events are relayed through Supabase Realtime (see apps/api/src/realtime/events.ts).
const handler = serverless(createApp());

export default function (req: any, res: any) {
  return handler(req, res);
}
