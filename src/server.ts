import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { createLogger } from './shared/logger.ts';

const env = loadEnv();
const logger = createLogger(env);

const server = createApp({ env, logger }).listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API ready at http://localhost:${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close();
  });
}
