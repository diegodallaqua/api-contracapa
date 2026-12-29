import type { CookieOptions, Request } from 'express';
import type { Env } from '../../config/env.ts';

export const SESSION_COOKIE = 'contracapa_session';

const SECONDS_PER_DAY = 24 * 60 * 60;

export const sessionTtlInSeconds = ({ SESSION_TTL_DAYS }: Env): number =>
  SESSION_TTL_DAYS * SECONDS_PER_DAY;

export const createSessionCookieOptions = (env: Env): CookieOptions => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: env.COOKIE_SAME_SITE,
  path: '/',
});

export const readSessionCookie = (req: Request): string | undefined => {
  const cookies = req.cookies as Record<string, string | undefined>;
  return cookies[SESSION_COOKIE];
};
