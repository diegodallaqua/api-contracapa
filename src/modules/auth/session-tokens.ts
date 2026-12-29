import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { User } from '../users/user.ts';

const claimsSchema = z.object({
  sub: z.coerce.number().int(),
  csrf: z.string(),
  pwd: z.string(),
});

interface SessionTokensOptions {
  secret: string;
  ttlInSeconds: number;
}

/** Changes together with the password, which invalidates the sessions opened before it. */
const fingerprintOf = ({ passwordHash }: Pick<User, 'passwordHash'>): string =>
  createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);

export function createSessionTokens({ secret, ttlInSeconds }: SessionTokensOptions) {
  return {
    issue(user: Pick<User, 'id' | 'passwordHash'>): { token: string; csrfToken: string } {
      const csrfToken = randomBytes(32).toString('base64url');
      const token = jwt.sign({ csrf: csrfToken, pwd: fingerprintOf(user) }, secret, {
        algorithm: 'HS256',
        subject: String(user.id),
        expiresIn: ttlInSeconds,
      });

      return { token, csrfToken };
    },

    /** Returns null for a missing, forged or expired token. */
    read(token: string | undefined): { userId: number; csrfToken: string; pwd: string } | null {
      if (!token) return null;

      try {
        const { sub, csrf, pwd } = claimsSchema.parse(
          jwt.verify(token, secret, { algorithms: ['HS256'] }),
        );
        return { userId: sub, csrfToken: csrf, pwd };
      } catch {
        return null;
      }
    },

    belongsTo: ({ pwd }: { pwd: string }, user: User): boolean => pwd === fingerprintOf(user),
  };
}

export type SessionTokens = ReturnType<typeof createSessionTokens>;
