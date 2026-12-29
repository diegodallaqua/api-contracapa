import { z } from 'zod';

const r2Schema = z.object({
  R2_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/, 'Expected the 32 characters of the account ID'),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),
  R2_PUBLIC_URL: z
    .url({ protocol: /^https$/ })
    .transform((url) => (url.endsWith('/') ? url.slice(0, -1) : url)),
});

const envSchema = z.object({
  // Secure by default: only an explicit "development" or "test" allows cookies without HTTPS.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3333),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string().min(32),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
  WEB_ORIGINS: z
    .string()
    .transform((origins) => origins.split(',').map((origin) => origin.trim()))
    .pipe(z.array(z.url()).min(1)),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  OPEN_LIBRARY_TIMEOUT_MS: z.coerce.number().int().min(100).default(6_000),
  OPEN_LIBRARY_USER_AGENT: z.string().min(1).default('book-club-server/1.0'),
  R2: r2Schema.optional(),
});

export type Env = z.infer<typeof envSchema>;
export type R2Settings = z.infer<typeof r2Schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Covers need every variable of R2. With all of them blank, the API runs without the bucket.
  const usesR2 = Object.keys(r2Schema.shape).some((name) => source[name]);
  const result = envSchema.safeParse({ ...source, R2: usesR2 ? source : undefined });

  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }

  return result.data;
}
