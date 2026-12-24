import { describe, expect, it, vi } from 'vitest';
import { buildReading } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import type { BookRepository } from '../books/books.repository.ts';
import type { ReadingRepository } from './readings.repository.ts';
import { createReadingService } from './readings.service.ts';

const READER = 1;
const BOOK = { id: 100, title: 'Dom Casmurro' };

const createService = (
  readings: Partial<ReadingRepository>,
  findBookById = vi.fn().mockResolvedValue(BOOK),
) =>
  createReadingService({
    readingRepository: fake<ReadingRepository>(readings),
    bookRepository: fake<BookRepository>({ findById: findBookById }),
  });

describe('addToShelf', () => {
  it('adds the book with the number of pages of the edition', async () => {
    const create = vi.fn().mockResolvedValue(buildReading());
    const service = createService({ findByUserAndBook: vi.fn().mockResolvedValue(null), create });

    await service.addToShelf(READER, { bookId: 100, numberOfPages: 256 });

    expect(create).toHaveBeenCalledWith({ userId: READER, bookId: 100, numberOfPages: 256 });
  });

  it('refuses a book that is already on the shelf', async () => {
    const service = createService({
      findByUserAndBook: vi.fn().mockResolvedValue(buildReading()),
    });

    await expect(
      service.addToShelf(READER, { bookId: 100, numberOfPages: 256 }),
    ).rejects.toMatchObject({ kind: 'conflict', code: 'BOOK_ALREADY_ON_SHELF' });
  });

  it('refuses a book that does not exist', async () => {
    const service = createService({}, vi.fn().mockResolvedValue(null));

    await expect(
      service.addToShelf(READER, { bookId: 404, numberOfPages: 256 }),
    ).rejects.toMatchObject({ kind: 'notFound', code: 'BOOK_NOT_FOUND' });
  });
});

describe('updateProgress', () => {
  it('accepts up to the last page of the edition', async () => {
    const updateCurrentPage = vi.fn().mockResolvedValue(buildReading({ currentPage: 256 }));
    const service = createService({
      findOwned: vi.fn().mockResolvedValue(buildReading({ numberOfPages: 256 })),
      updateCurrentPage,
    });

    await service.updateProgress(READER, 10, 256);

    expect(updateCurrentPage).toHaveBeenCalledWith(10, 256);
  });

  it('refuses a page after the end of the edition, pointing at the field', async () => {
    const service = createService({
      findOwned: vi.fn().mockResolvedValue(buildReading({ numberOfPages: 256 })),
    });

    await expect(service.updateProgress(READER, 10, 257)).rejects.toMatchObject({
      kind: 'validation',
      fields: { currentPage: 'Informe uma página válida entre 1 e 256 para esta edição.' },
    });
  });

  it('refuses the reading of somebody else', async () => {
    const service = createService({ findOwned: vi.fn().mockResolvedValue(null) });

    await expect(service.updateProgress(READER, 10, 5)).rejects.toMatchObject({
      kind: 'notFound',
    });
  });
});
