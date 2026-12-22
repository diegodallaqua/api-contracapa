import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.ts';
import { errorHandler, notFoundHandler } from './shared/http/error-handler.ts';
import { createOriginGuard } from './shared/http/origin-guard.ts';

interface AppDependencies {
  env: Env;
  logger: Logger;
}

/** One line per request. The query string is left out because searches may contain names. */
const createRequestLogger = (logger: Logger): RequestHandler =>
  pinoHttp({
    logger,
    genReqId: (_req, res) => {
      const requestId = randomUUID();
      res.setHeader('X-Request-Id', requestId);
      return requestId;
    },
    serializers: {
      req: ({ id, method, url }: { id: string; method: string; url: string }) => ({
        id,
        method,
        path: url.split('?')[0],
      }),
      res: ({ statusCode }: { statusCode: number }) => ({ statusCode }),
    },
    customLogLevel: (_req, { statusCode }) => {
      if (statusCode >= 500) return 'error';
      return statusCode >= 400 ? 'warn' : 'info';
    },
  });

export function createApp({ env, logger }: AppDependencies): Express {
  const app = express();

  app.disable('etag');

  app.use(createRequestLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type'],
    }),
  );
  app.use(createOriginGuard(env.WEB_ORIGINS));
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
