import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { createOpenLibraryClient } from './modules/books/open-library.client.ts';
import { createPrismaClient } from './shared/database.ts';
import { createLogger } from './shared/logger.ts';

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrismaClient(env.DATABASE_URL);
const openLibrary = createOpenLibraryClient({
  timeoutInMs: env.OPEN_LIBRARY_TIMEOUT_MS,
  userAgent: env.OPEN_LIBRARY_USER_AGENT,
});

const server = createApp({ env, logger, prisma, openLibrary }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API ready at http://localhost:${env.PORT}/api, documented at /docs`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => void prisma.$disconnect());
  });
}
