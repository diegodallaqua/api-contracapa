import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { createPrismaClient } from './shared/database.ts';
import { createLogger } from './shared/logger.ts';

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrismaClient(env.DATABASE_URL);

const server = createApp({ env, logger, prisma }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API ready at http://localhost:${env.PORT}/api`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => void prisma.$disconnect());
  });
}
