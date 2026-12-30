import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { createApiRouter, type ApiDependencies } from './api-router.ts';
import { openApiDocument } from './docs/openapi.ts';
import { errorHandler, notFoundHandler } from './shared/http/error-handler.ts';
import { createOriginGuard } from './shared/http/origin-guard.ts';

interface AppDependencies extends ApiDependencies {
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

/** Responses carry personal data, so neither browsers nor proxies may keep them. */
const preventCaching: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export function createApp({ logger, ...dependencies }: AppDependencies): Express {
  const { env } = dependencies;
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('etag');

  app.use(createRequestLogger(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );
  app.use(createOriginGuard(env.WEB_ORIGINS));
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  // Apart from /health, so that a database failure does not make the host restart the API.
  app.get('/health/database', async (_req, res) => {
    await dependencies.prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  app.get('/docs.json', (_req, res) => {
    res.json(openApiDocument);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use('/api', preventCaching, createApiRouter(dependencies));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
