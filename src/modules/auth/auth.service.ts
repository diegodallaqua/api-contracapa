import { AppError } from '../../shared/app-error.ts';
import type { PasswordHasher } from '../../shared/password-hasher.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { User } from '../users/user.ts';
import type { UserRepository } from '../users/users.repository.ts';
import type { LoginInput } from './auth.schemas.ts';
import { DEMO_SHELF } from './demo-shelf.ts';
import type { SessionTokens } from './session-tokens.ts';

// A valid hash that matches no password. See `login`.
const DUMMY_HASH = '$2b$12$VZwX0AAw5Gkbjz4AHNRrheoG9agDXUUiO.DHyoxWLNpLiaL07K3Vy';

export interface Session {
  user: User;
  csrfToken: string;
}

interface Dependencies {
  userRepository: UserRepository;
  readingRepository: ReadingRepository;
  passwordHasher: PasswordHasher;
  sessionTokens: SessionTokens;
}

export function createAuthService({
  userRepository,
  readingRepository,
  passwordHasher,
  sessionTokens,
}: Dependencies) {
  return {
    async login({ email, password }: LoginInput): Promise<User> {
      const user = await userRepository.findByEmail(email);

      // Always comparing a hash keeps the response time from revealing which e-mails have accounts.
      const matches = await passwordHasher.matches(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !matches) {
        throw new AppError('unauthenticated', 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
      }

      return user;
    },

    /** The demo account is shared, so every visit starts again from the original progress. */
    async startDemo(): Promise<User> {
      const user = await userRepository.findFirstByType('demo');
      if (!user) {
        throw new AppError(
          'notFound',
          'DEMO_UNAVAILABLE',
          'A estante de demonstração não está disponível no momento.',
        );
      }

      await readingRepository.restoreProgress(user.id, DEMO_SHELF);
      return user;
    },

    openSession(user: User): { token: string; csrfToken: string } {
      return sessionTokens.issue(user);
    },

    /** Reads the user again on every request, so deleted or changed accounts take effect at once. */
    async resolveSession(token: string | undefined): Promise<Session | null> {
      const claims = sessionTokens.read(token);
      if (!claims) return null;

      const user = await userRepository.findById(claims.userId);
      if (!user || !sessionTokens.belongsTo(claims, user)) return null;

      return { user, csrfToken: claims.csrfToken };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
