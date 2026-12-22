import type { RequestHandler } from 'express';
import { AppError } from '../app-error.ts';

export const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * First line of defense against CSRF: browsers always send Origin on cross-site writes, including
 * the ones made before there is a session (sign-up, login). Requests without the header come from
 * non-browser clients, which carry no ambient cookies.
 */
export function createOriginGuard(allowedOrigins: string[]): RequestHandler {
  return (req, _res, next) => {
    const origin = req.get('origin');

    if (SAFE_METHODS.has(req.method) || !origin) {
      next();
      return;
    }

    const isSameHost = URL.parse(origin)?.host === req.get('host');
    if (!isSameHost && !allowedOrigins.includes(origin)) {
      throw new AppError('forbidden', 'ORIGIN_NOT_ALLOWED', 'Origem da requisição não permitida.');
    }

    next();
  };
}
