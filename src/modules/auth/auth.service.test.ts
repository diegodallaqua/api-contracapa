import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildUser } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import type { PasswordHasher } from '../../shared/password-hasher.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { UserRepository } from '../users/users.repository.ts';
import { createAuthService } from './auth.service.ts';
import { DEMO_SHELF } from './demo-shelf.ts';
import { createSessionTokens } from './session-tokens.ts';

const ONE_HOUR = 3600;
const user = buildUser();

function createService(
  users: Partial<UserRepository>,
  { readings = {}, secret = 'a-secret-only-used-by-these-tests' } = {},
) {
  const passwordHasher = fake<PasswordHasher>({
    matches: (password, hash) => Promise.resolve(password === 'correct' && hash === 'stored-hash'),
  });

  return createAuthService({
    userRepository: fake<UserRepository>(users),
    readingRepository: fake<ReadingRepository>(readings),
    passwordHasher,
    sessionTokens: createSessionTokens({ secret, ttlInSeconds: ONE_HOUR }),
  });
}

describe('login', () => {
  it('returns the user when the password matches', async () => {
    const service = createService({ findByEmail: vi.fn().mockResolvedValue(user) });

    await expect(service.login({ email: user.email, password: 'correct' })).resolves.toEqual(user);
  });

  it('gives the same answer for a wrong password and for an unknown e-mail', async () => {
    const knownEmail = createService({ findByEmail: vi.fn().mockResolvedValue(user) });
    const unknownEmail = createService({ findByEmail: vi.fn().mockResolvedValue(null) });
    const refusal = {
      kind: 'unauthenticated',
      code: 'INVALID_CREDENTIALS',
      message: 'E-mail ou senha incorretos.',
    };

    await expect(knownEmail.login({ email: user.email, password: 'wrong' })).rejects.toMatchObject(
      refusal,
    );
    await expect(
      unknownEmail.login({ email: 'nobody@example.com', password: 'correct' }),
    ).rejects.toMatchObject(refusal);
  });
});

describe('resolveSession', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('recognizes the session it opened', async () => {
    const service = createService({ findById: vi.fn().mockResolvedValue(user) });
    const { token, csrfToken } = service.openSession(user);

    await expect(service.resolveSession(token)).resolves.toEqual({ user, csrfToken });
  });

  it('refuses a missing, malformed or forged token', async () => {
    const findById = vi.fn().mockResolvedValue(user);
    const service = createService({ findById });
    const forger = createService({}, { secret: 'another-secret-with-enough-length' });

    await expect(service.resolveSession(undefined)).resolves.toBeNull();
    await expect(service.resolveSession('not-a-token')).resolves.toBeNull();
    await expect(service.resolveSession(forger.openSession(user).token)).resolves.toBeNull();
    expect(findById).not.toHaveBeenCalled();
  });

  it('refuses an expired token', async () => {
    const service = createService({ findById: vi.fn().mockResolvedValue(user) });
    const { token } = service.openSession(user);

    vi.advanceTimersByTime((ONE_HOUR + 1) * 1000);

    await expect(service.resolveSession(token)).resolves.toBeNull();
  });

  it('refuses the token of a deleted account', async () => {
    const service = createService({ findById: vi.fn().mockResolvedValue(null) });

    await expect(service.resolveSession(service.openSession(user).token)).resolves.toBeNull();
  });

  it('refuses tokens issued before the password changed', async () => {
    const withNewPassword = buildUser({ passwordHash: 'another-hash' });
    const service = createService({ findById: vi.fn().mockResolvedValue(withNewPassword) });

    await expect(service.resolveSession(service.openSession(user).token)).resolves.toBeNull();
  });
});

describe('startDemo', () => {
  it('reopens the demo shelf from its original progress', async () => {
    const demoUser = buildUser({ id: 3, type: 'demo' });
    const restoreProgress = vi.fn().mockResolvedValue(undefined);
    const service = createService(
      { findFirstByType: vi.fn().mockResolvedValue(demoUser) },
      { readings: { restoreProgress } },
    );

    await expect(service.startDemo()).resolves.toEqual(demoUser);
    expect(restoreProgress).toHaveBeenCalledWith(3, DEMO_SHELF);
  });

  it('explains when the demo account does not exist', async () => {
    const service = createService({ findFirstByType: vi.fn().mockResolvedValue(null) });

    await expect(service.startDemo()).rejects.toMatchObject({ code: 'DEMO_UNAVAILABLE' });
  });
});
