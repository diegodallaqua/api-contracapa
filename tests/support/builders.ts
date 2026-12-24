import type { Reading } from '../../src/modules/readings/readings.schemas.ts';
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

export const buildReading = (overrides: Partial<Reading> = {}): Reading => ({
  id: 10,
  numberOfPages: 256,
  currentPage: 142,
  updatedAt: new Date('2026-10-20T12:00:00Z'),
  book: { id: 100, title: 'Dom Casmurro', author: 'Machado de Assis', coverUrl: null },
  ...overrides,
});
