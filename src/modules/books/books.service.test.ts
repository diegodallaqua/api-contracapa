import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '../../../tests/support/fake.ts';
import type { ReviewWriter } from '../reviews/review-writer.ts';
import type { BookRepository } from './books.repository.ts';
import type { Book } from './books.schemas.ts';
import { createBookService } from './books.service.ts';
import type { CoverStorage } from './cover-storage.ts';
import type { OpenLibraryBook, OpenLibraryClient } from './open-library.client.ts';

const work = (overrides: Partial<OpenLibraryBook> = {}): OpenLibraryBook => ({
  openLibraryId: 'OL1W',
  title: 'Dom Casmurro',
  author: 'Machado de Assis',
  coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg',
  suggestedNumberOfPages: 269,
  ...overrides,
});

const localBook: Book = { ...work(), id: 7, suggestedNumberOfPages: 256 };
const wake = vi.fn();

beforeEach(() => wake.mockClear());

const createService = (
  books: Partial<BookRepository>,
  openLibrary: Partial<OpenLibraryClient> = {},
  coverStorage: Partial<CoverStorage> = {},
) =>
  createBookService({
    bookRepository: fake<BookRepository>(books),
    openLibrary: fake<OpenLibraryClient>(openLibrary),
    coverStorage: fake<CoverStorage>(coverStorage),
    reviewWriter: fake<ReviewWriter>({ wake }),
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

  it('leaves out what has no author, number of pages or cover', async () => {
    const withoutCover = { ...localBook, openLibraryId: 'OL4W', coverUrl: null };
    const service = createService(
      { findManyByOpenLibraryId: vi.fn().mockResolvedValue([withoutCover]) },
      {
        search: vi
          .fn()
          .mockResolvedValue([
            work({ openLibraryId: 'OL1W', author: null }),
            work({ openLibraryId: 'OL2W', suggestedNumberOfPages: null }),
            work({ openLibraryId: 'OL3W', coverUrl: null }),
            work({ openLibraryId: 'OL4W' }),
            work({ openLibraryId: 'OL5W' }),
          ]),
      },
    );

    const results = await service.searchOpenLibrary('dom casmurro');

    expect(results.map(({ openLibraryId }) => openLibraryId)).toEqual(['OL5W']);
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
  const input = {
    title: 'Iracema',
    author: 'José de Alencar',
    numberOfPages: 128,
    coverUrl: null,
  };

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

describe('the review of a book', () => {
  const input = {
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    numberOfPages: 256,
    coverUrl: null,
  };

  const createCatalog = (sameWork: Book | null) =>
    createService(
      {
        findByOpenLibraryId: vi.fn().mockResolvedValue(null),
        findByTitleAndAuthor: vi.fn().mockResolvedValue(sameWork),
        create: vi.fn().mockResolvedValue(localBook),
      },
      { findById: vi.fn().mockResolvedValue(work()) },
    );

  it('is asked for in every way of adding a book', async () => {
    const service = createCatalog(null);

    await service.createManually(input);
    await service.importFromOpenLibrary('OL1W');
    await service.create(work());

    expect(wake).toHaveBeenCalledTimes(3);
  });

  it('is not asked for again when the book is already in the catalog', async () => {
    const service = createCatalog(localBook);

    await service.createManually(input);
    await service.importFromOpenLibrary('OL1W');

    expect(wake).not.toHaveBeenCalled();
  });
});

describe('covers', () => {
  const uploaded = 'https://covers.example.com/covers/1.webp';
  const input = { title: 'Dom Casmurro', author: 'Machado de Assis', numberOfPages: 256 };

  function createServiceWithCovers(books: Partial<BookRepository>) {
    const remove = vi.fn<CoverStorage['remove']>().mockResolvedValue();
    const owns = (coverUrl: string) => coverUrl === uploaded;
    return { remove, service: createService(books, {}, { owns, remove }) };
  }

  it('from other sites are refused', async () => {
    const { service } = createServiceWithCovers({});

    await expect(
      service.createManually({ ...input, coverUrl: 'https://example.com/pixel.gif' }),
    ).rejects.toMatchObject({ kind: 'validation', code: 'UNKNOWN_COVER' });
  });

  it('complete a book that has none', async () => {
    const update = vi.fn().mockResolvedValue({ ...localBook, coverUrl: uploaded });
    const { service, remove } = createServiceWithCovers({
      findByTitleAndAuthor: vi.fn().mockResolvedValue({ ...localBook, coverUrl: null }),
      update,
    });

    await service.createManually({ ...input, coverUrl: uploaded });

    expect(update).toHaveBeenCalledWith(localBook.id, { coverUrl: uploaded });
    expect(remove).not.toHaveBeenCalled();
  });

  it('do not replace the one that readers already know', async () => {
    const known = { ...localBook, coverUrl: '/covers/dom-casmurro.webp' };
    const { service, remove } = createServiceWithCovers({
      findByTitleAndAuthor: vi.fn().mockResolvedValue(known),
      isCoverInUse: vi.fn().mockResolvedValue(false),
    });

    await expect(service.createManually({ ...input, coverUrl: uploaded })).resolves.toEqual(known);
    expect(remove).toHaveBeenCalledWith(uploaded);
  });

  it('leave the storage when they are replaced, unless another book shows them', async () => {
    const isCoverInUse = vi.fn().mockResolvedValue(true);
    const { service, remove } = createServiceWithCovers({
      findById: vi.fn().mockResolvedValue({ ...localBook, coverUrl: uploaded }),
      update: vi.fn().mockResolvedValue(localBook),
      isCoverInUse,
    });

    await service.update(localBook.id, { coverUrl: null });
    expect(remove).not.toHaveBeenCalled();

    isCoverInUse.mockResolvedValue(false);
    await service.update(localBook.id, { coverUrl: null });
    expect(remove).toHaveBeenCalledWith(uploaded);
  });

  it('stay when the book changes in other ways', async () => {
    const book = { ...localBook, coverUrl: uploaded };
    const { service, remove } = createServiceWithCovers({
      findById: vi.fn().mockResolvedValue(book),
      update: vi.fn().mockResolvedValue({ ...book, title: 'Outro título' }),
    });

    await service.update(localBook.id, { title: 'Outro título' });

    expect(remove).not.toHaveBeenCalled();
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
