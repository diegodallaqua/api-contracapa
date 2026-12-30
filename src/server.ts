import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import {
  createCoverStorage,
  createR2Client,
  disabledCoverStorage,
} from './modules/books/cover-storage.ts';
import { createOpenLibraryClient } from './modules/books/open-library.client.ts';
import { createDiscussionChannel } from './modules/comments/discussion-channel.ts';
import { createPrismaClient } from './shared/database.ts';
import { createLogger } from './shared/logger.ts';

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrismaClient(env.DATABASE_URL);
const openLibrary = createOpenLibraryClient({
  timeoutInMs: env.OPEN_LIBRARY_TIMEOUT_MS,
  userAgent: env.OPEN_LIBRARY_USER_AGENT,
});
const coverStorage = env.R2
  ? createCoverStorage({
      client: createR2Client(env.R2),
      bucket: env.R2.R2_BUCKET,
      publicUrl: env.R2.R2_PUBLIC_URL,
      logger,
    })
  : disabledCoverStorage;
const discussionChannel = createDiscussionChannel();

const app = createApp({ env, logger, prisma, openLibrary, coverStorage, discussionChannel });
const server = app.listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API ready at http://localhost:${env.PORT}/api, documented at /docs`);
  if (!env.R2) logger.warn('Cover uploads are off: the R2_* variables are blank');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    discussionChannel.close();
    server.close(() => void prisma.$disconnect());
  });
}
