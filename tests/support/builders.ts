import type { User } from '../../src/modules/users/user.ts';

export const buildUser = (overrides: Partial<User> = {}): User => ({
  id: 1,
  name: 'Clara Mendes',
  email: 'clara@example.com',
  type: 'reader',
  createdAt: new Date('2026-10-01T12:00:00Z'),
  passwordHash: 'stored-hash',
  ...overrides,
});
