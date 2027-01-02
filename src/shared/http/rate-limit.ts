import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../app-error.ts';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Slows down password guessing, automated sign-ups and mass registrations from one address. */
export function createRateLimit(limit: number): RequestHandler {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new AppError(
          'rateLimited',
          'TOO_MANY_REQUESTS',
          'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
        ),
      );
    },
  });
}
