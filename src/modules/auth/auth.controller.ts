import type { CookieOptions, RequestHandler, Response } from 'express';
import { parse } from '../../shared/validation.ts';
import type { User } from '../users/user.ts';
import { toUserDto } from '../users/users.schemas.ts';
import type { UserService } from '../users/users.service.ts';
import { loginSchema, registerSchema } from './auth.schemas.ts';
import type { AuthService } from './auth.service.ts';
import { readSessionCookie, SESSION_COOKIE } from './session-cookie.ts';

interface Dependencies {
  authService: AuthService;
  userService: UserService;
  cookieOptions: CookieOptions;
  sessionTtlInSeconds: number;
}

export function createAuthController({
  authService,
  userService,
  cookieOptions,
  sessionTtlInSeconds,
}: Dependencies) {
  function startSession(res: Response, user: User): void {
    const { token, csrfToken } = authService.openSession(user);

    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: sessionTtlInSeconds * 1000 });
    res.json({ user: toUserDto(user), csrfToken });
  }

  return {
    register: async (req, res) => {
      const input = parse(registerSchema, req.body);
      const user = await userService.create({ ...input, type: 'reader' });
      startSession(res.status(201), user);
    },

    login: async (req, res) => {
      startSession(res, await authService.login(parse(loginSchema, req.body)));
    },

    startDemo: async (_req, res) => {
      startSession(res, await authService.startDemo());
    },

    logout: (_req, res) => {
      res.clearCookie(SESSION_COOKIE, cookieOptions).status(204).end();
    },

    getSession: async (req, res) => {
      const session = await authService.resolveSession(readSessionCookie(req));
      res.json({
        user: session && toUserDto(session.user),
        csrfToken: session?.csrfToken ?? null,
      });
    },
  } satisfies Record<string, RequestHandler>;
}

export type AuthController = ReturnType<typeof createAuthController>;
