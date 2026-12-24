import { AppError } from '../../shared/app-error.ts';
import { normalizeText } from '../../shared/search-text.ts';
import { PAGE_SIZE, type ListQuery } from '../../shared/validation.ts';
import type { BookRepository } from './books.repository.ts';
import type { Book, BookData, BookResult, CreateBookInput } from './books.schemas.ts';
import type { OpenLibraryClient } from './open-library.client.ts';

const SEARCH_LIMIT = 10;

interface Dependencies {
  bookRepository: BookRepository;
  openLibrary: OpenLibraryClient;
}

/** The Open Library often lists the same work more than once, with small spelling differences. */
function withoutRepeatedWorks<Result extends BookResult>(results: Result[]): Result[] {
  const works = new Map<string, Result>();

  for (const result of results) {
    const work = `${normalizeText(result.title)}|${normalizeText(result.author ?? '')}`;
    if (!works.has(work)) works.set(work, result);
  }

  return [...works.values()];
}

export function createBookService({ bookRepository, openLibrary }: Dependencies) {
  async function ensureOpenLibraryIdIsFree(openLibraryId: string, bookId?: number): Promise<void> {
    const existing = await bookRepository.findByOpenLibraryId(openLibraryId);
    if (existing && existing.id !== bookId) {
      const message = `Este identificador já pertence ao livro "${existing.title}".`;
      throw new AppError('conflict', 'OPEN_LIBRARY_ID_IN_USE', message, {
        fields: { openLibraryId: message },
      });
    }
  }

  async function ensureExists(id: number): Promise<void> {
    if (!(await bookRepository.findById(id))) {
      throw new AppError('notFound', 'BOOK_NOT_FOUND', 'Livro não encontrado.');
    }
  }

  return {
    /** Without a search text, suggests the books most read in the club. */
    search(search: string): Promise<Book[]> {
      return bookRepository.search({ search, limit: SEARCH_LIMIT });
    },

    /** Works that are already in the local catalog are returned as such, with their id. */
    async searchOpenLibrary(search: string): Promise<BookResult[]> {
      const found = await openLibrary.search(search);
      const localBooks = await bookRepository.findManyByOpenLibraryId(
        found.map(({ openLibraryId }) => openLibraryId),
      );
      const localById = new Map(localBooks.map((book) => [book.openLibraryId, book]));

      return withoutRepeatedWorks(
        found.map((book) => localById.get(book.openLibraryId) ?? { ...book, id: null }),
      );
    },

    /** Copies a work to the local catalog, reading its data from the source and not the client. */
    async importFromOpenLibrary(openLibraryId: string): Promise<Book> {
      const imported = await bookRepository.findByOpenLibraryId(openLibraryId);
      if (imported) return imported;

      const book = await openLibrary.findById(openLibraryId);
      if (!book) {
        throw new AppError('notFound', 'BOOK_NOT_FOUND', 'Livro não encontrado na Open Library.');
      }

      const sameWork = await bookRepository.findByTitleAndAuthor(book.title, book.author);
      return sameWork ?? bookRepository.create(book);
    },

    /** Readers of the same work share one book, otherwise their comments would never meet. */
    async createManually({ title, author, numberOfPages }: CreateBookInput): Promise<Book> {
      const sameWork = await bookRepository.findByTitleAndAuthor(title, author);
      return (
        sameWork ??
        bookRepository.create({
          title,
          author,
          suggestedNumberOfPages: numberOfPages,
          coverUrl: null,
          openLibraryId: null,
        })
      );
    },

    async list({ search, page }: ListQuery): Promise<{ items: Book[]; total: number }> {
      const [items, total] = await Promise.all([
        bookRepository.search({ search, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
        bookRepository.count(search),
      ]);
      return { items, total };
    },

    async create(data: BookData): Promise<Book> {
      if (data.openLibraryId) await ensureOpenLibraryIdIsFree(data.openLibraryId);
      return bookRepository.create(data);
    },

    async update(id: number, changes: Partial<BookData>): Promise<Book> {
      await ensureExists(id);
      if (changes.openLibraryId) await ensureOpenLibraryIdIsFree(changes.openLibraryId, id);
      return bookRepository.update(id, changes);
    },

    async remove(id: number): Promise<void> {
      await ensureExists(id);
      await bookRepository.remove(id);
    },
  };
}

export type BookService = ReturnType<typeof createBookService>;
