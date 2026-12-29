import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '../../generated/prisma/client.ts';
import { AppError, type ErrorKind } from '../app-error.ts';

const STATUS_BY_KIND: Record<ErrorKind, number> = {
  validation: 400,
  unauthenticated: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  payloadTooLarge: 413,
  rateLimited: 429,
  unavailable: 503,
};

export const notFoundHandler: RequestHandler = () => {
  throw new AppError('notFound', 'ROUTE_NOT_FOUND', 'Este endereço não existe.');
};

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const appError = toAppError(error);

  if (!appError) {
    req.log.error({ err: error }, 'Unexpected error');
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Algo deu errado. Tente novamente em instantes.' },
    });
    return;
  }

  if (appError.kind === 'unavailable') req.log.warn({ err: appError }, 'Dependency unavailable');

  const { code, message, fields } = appError;
  res.status(STATUS_BY_KIND[appError.kind]).json({ error: { code, message, fields } });
};

function toAppError(error: unknown): AppError | undefined {
  if (error instanceof AppError) return error;
  if (error instanceof Prisma.PrismaClientKnownRequestError) return fromPrismaError(error);
  return fromHttpError(error);
}

/** Safety net for races between the checks made by the services and the write itself. */
function fromPrismaError(error: Prisma.PrismaClientKnownRequestError): AppError | undefined {
  switch (error.code) {
    case 'P2002':
      return new AppError('conflict', 'ALREADY_EXISTS', 'Este registro já existe.');
    case 'P2003':
      return new AppError(
        'conflict',
        'CONCURRENT_CHANGE',
        'Os dados mudaram durante a operação. Tente novamente.',
      );
    case 'P2025':
      return new AppError('notFound', 'NOT_FOUND', 'Este registro não existe mais.');
    default:
      return undefined;
  }
}

/** Errors raised by Express itself, such as malformed JSON or an invalid URL encoding. */
function fromHttpError(error: unknown): AppError | undefined {
  if (!(error instanceof Error) || !('status' in error)) return undefined;
  if (typeof error.status !== 'number' || error.status >= 500) return undefined;

  return error.status === 413
    ? new AppError('payloadTooLarge', 'PAYLOAD_TOO_LARGE', 'O conteúdo enviado é grande demais.')
    : new AppError('validation', 'INVALID_REQUEST', 'Não foi possível entender a requisição.');
}
