import { createApp } from '../apps/api/dist/app';

// Vercel Node.js Functions pass (IncomingMessage, ServerResponse) directly,
// which is exactly Express's request handler signature — no adapter required.
const app = createApp();

export default app;
