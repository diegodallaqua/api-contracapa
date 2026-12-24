import { describe, expect, it, vi } from 'vitest';
import { fake } from '../../../tests/support/fake.ts';
import type { BookRepository } from './books.repository.ts';
import type { Book } from './books.schemas.ts';
import { createBookService } from './books.service.ts';
import type { OpenLibraryBook, OpenLibraryClient } from './open-library.client.ts';

const work = (overrides: Partial<OpenLibraryBook> = {}): OpenLibraryBook => ({
  openLibraryId: 'OL1W',
  title: 'Dom Casmurro',
  author: 'Machado de Assis',
  coverUrl: null,
  suggestedNumberOfPages: 269,
  ...overrides,
});

const localBook: Book = { ...work(), id: 7, suggestedNumberOfPages: 256 };

const createService = (
  books: Partial<BookRepository>,
  openLibrary: Partial<OpenLibraryClient> = {},
) =>
  createBookService({
    bookRepository: fake<BookRepository>(books),
    openLibrary: fake<OpenLibraryClient>(openLibrary),
  });

describe('searchOpenLibrary', () => {
  it('returns the local record of a work that is already in the catalog', async () => {
    const service = createService(
      { findManyByOpenLibraryId: vi.fn().mockResolvedValue([localBook]) },
      {
        search: vi
          .fn()
          .mockResolvedValue([work(), work({ openLibraryId: 'OL2W', title: 'Esaú e Jacó' })]),
      },
    );

    const results = await service.searchOpenLibrary('machado');

    expect(results).toEqual([
      localBook,
      expect.objectContaining({ id: null, openLibraryId: 'OL2W' }),
    ]);
  });

  it('keeps only the first of the works with the same title and author', async () => {
    const service = createService(
      { findManyByOpenLibraryId: vi.fn().mockResolvedValue([]) },
      {
        search: vi
          .fn()
          .mockResolvedValue([
            work({ openLibraryId: 'OL1W', title: 'Memórias póstumas de Brás Cubas' }),
            work({ openLibraryId: 'OL2W', title: 'Memorias Postumas de Bras Cubas ' }),
          ]),
      },
    );

    const results = await service.searchOpenLibrary('bras cubas');

    expect(results.map(({ openLibraryId }) => openLibraryId)).toEqual(['OL1W']);
  });
});

describe('importFromOpenLibrary', () => {
  it('reuses the book that was already imported, without calling the Open Library', async () => {
    const service = createService({ findByOpenLibraryId: vi.fn().mockResolvedValue(localBook) });

    await expect(service.importFromOpenLibrary('OL1W')).resolves.toEqual(localBook);
  });

  it('reuses a book registered manually with the same title and author', async () => {
    const service = createService(
      {
        findByOpenLibraryId: vi.fn().mockResolvedValue(null),
        findByTitleAndAuthor: vi.fn().mockResolvedValue(localBook),
      },
      { findById: vi.fn().mockResolvedValue(work()) },
    );

    await expect(service.importFromOpenLibrary('OL1W')).resolves.toEqual(localBook);
  });

  it('saves the data that came from the Open Library', async () => {
    const create = vi.fn().mockResolvedValue(localBook);
    const service = createService(
      {
        findByOpenLibraryId: vi.fn().mockResolvedValue(null),
        findByTitleAndAuthor: vi.fn().mockResolvedValue(null),
        create,
      },
      { findById: vi.fn().mockResolvedValue(work()) },
    );

    await service.importFromOpenLibrary('OL1W');

    expect(create).toHaveBeenCalledWith(work());
  });

  it('refuses a work that does not exist', async () => {
    const service = createService(
      { findByOpenLibraryId: vi.fn().mockResolvedValue(null) },
      { findById: vi.fn().mockResolvedValue(null) },
    );

    await expect(service.importFromOpenLibrary('OL404W')).rejects.toMatchObject({
      kind: 'notFound',
    });
  });
});

describe('createManually', () => {
  const input = { title: 'Iracema', author: 'José de Alencar', numberOfPages: 128 };

  it('creates the book, suggesting the pages of the first edition', async () => {
    const create = vi.fn().mockResolvedValue(localBook);
    const service = createService({
      findByTitleAndAuthor: vi.fn().mockResolvedValue(null),
      create,
    });

    await service.createManually(input);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Iracema', suggestedNumberOfPages: 128 }),
    );
  });

  it('returns the existing book so that readers share the same discussion', async () => {
    const service = createService({ findByTitleAndAuthor: vi.fn().mockResolvedValue(localBook) });

    await expect(service.createManually(input)).resolves.toEqual(localBook);
  });
});

describe('administration', () => {
  it('refuses an Open Library id that belongs to another book', async () => {
    const service = createService({
      findById: vi.fn().mockResolvedValue({ ...localBook, id: 8 }),
      findByOpenLibraryId: vi.fn().mockResolvedValue(localBook),
    });

    await expect(service.update(8, { openLibraryId: 'OL1W' })).rejects.toMatchObject({
      kind: 'conflict',
      code: 'OPEN_LIBRARY_ID_IN_USE',
    });
  });

  it('refuses to delete a book that does not exist', async () => {
    const service = createService({ findById: vi.fn().mockResolvedValue(null) });

    await expect(service.remove(404)).rejects.toMatchObject({ code: 'BOOK_NOT_FOUND' });
  });
});
