import { createServer } from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './db/prisma';
import { initSocketServer } from './realtime/socket';

const app = createApp();
const httpServer = createServer(app);
const io = initSocketServer(httpServer);
const server = httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'TeamFlow API + Socket.IO listening');
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  io.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
