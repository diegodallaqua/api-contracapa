export type ErrorKind =
  | 'validation'
  | 'unauthenticated'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'payloadTooLarge'
  | 'rateLimited'
  | 'unavailable';

interface AppErrorOptions {
  /** Messages by field name, so the client can point at the invalid input. */
  fields?: Record<string, string>;
  cause?: unknown;
}

/** An expected failure. The message is written for the reader and is safe to display. */
export class AppError extends Error {
  readonly kind: ErrorKind;
  readonly code: string;
  readonly fields: Record<string, string> | undefined;

  constructor(kind: ErrorKind, code: string, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.kind = kind;
    this.code = code;
    this.fields = options.fields;
  }
}
