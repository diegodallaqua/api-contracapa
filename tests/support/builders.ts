import type { StoredComment } from '../../src/modules/comments/comments.repository.ts';
import { calculatePosition } from '../../src/modules/comments/spoiler-rule.ts';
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

/** The position is derived from the page unless a test needs another one. */
export function buildComment(overrides: Partial<StoredComment> = {}): StoredComment {
  const { page = 34, numberOfPages = 256 } = overrides;

  return {
    id: 1000,
    bookId: 100,
    numberOfPages,
    authorId: 2,
    authorName: 'Rafael Nogueira',
    page,
    position: calculatePosition(page, numberOfPages),
    text: 'Um comentário sobre a leitura.',
    createdAt: new Date('2026-10-12T12:00:00Z'),
    isReportedByViewer: false,
    ...overrides,
  };
}

/** A text that could be published, with the exact length that a test needs. */
export const buildReviewText = (length = 2_500): string =>
  `${'Uma leitura sobre ciúme e memória, '.repeat(120).slice(0, length - 1)}.`;
