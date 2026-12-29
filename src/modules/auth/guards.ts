import type { Request, RequestHandler } from 'express';
import { AppError } from '../../shared/app-error.ts';
import { SAFE_METHODS } from '../../shared/http/origin-guard.ts';
import type { User } from '../users/user.ts';
import type { AuthService } from './auth.service.ts';
import { readSessionCookie } from './session-cookie.ts';

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

/** User attached by the guards. Only call it in routes protected by one of them. */
export function currentUser({ user }: Request): User {
  if (!user) throw new Error('This route is missing an authentication guard.');
  return user;
}

export function createGuards(authService: AuthService) {
  const authenticate: RequestHandler = async (req, _res, next) => {
    const session = await authService.resolveSession(readSessionCookie(req));
    if (!session) {
      throw new AppError(
        'unauthenticated',
        'UNAUTHENTICATED',
        'Entre na sua conta para continuar.',
      );
    }

    // Another site can make the browser send the cookie, but it cannot read this token.
    if (!SAFE_METHODS.has(req.method) && req.get('x-csrf-token') !== session.csrfToken) {
      throw new AppError(
        'forbidden',
        'INVALID_CSRF_TOKEN',
        'Sua sessão mudou. Atualize a página e tente novamente.',
      );
    }

    req.user = session.user;
    next();
  };

  const rejectDemoAccount: RequestHandler = (req, _res, next) => {
    if (currentUser(req).type === 'demo') {
      throw new AppError(
        'forbidden',
        'DEMO_ACCOUNT',
        'Isso não está disponível na demonstração. Saia e crie sua conta para participar do clube.',
      );
    }
    next();
  };

  const requireAdmin: RequestHandler = (req, _res, next) => {
    if (currentUser(req).type !== 'admin') {
      throw new AppError('forbidden', 'ADMIN_ONLY', 'Só administradores podem fazer isso.');
    }
    next();
  };

  return {
    /** Any valid session, including the demo one. */
    signedIn: [authenticate],
    /** Someone with an account of their own. */
    member: [authenticate, rejectDemoAccount],
    admin: [authenticate, requireAdmin],
  };
}

export type Guards = ReturnType<typeof createGuards>;
