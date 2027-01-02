import { AppError } from '../../shared/app-error.ts';
import { normalizeText } from '../../shared/search-text.ts';
import { PAGE_SIZE, type ListQuery } from '../../shared/validation.ts';
import type { ReviewWriter } from '../reviews/review-writer.ts';
import type { BookRepository } from './books.repository.ts';
import type { Book, BookData, BookResult, CreateBookInput } from './books.schemas.ts';
import { prepareCover } from './cover-image.ts';
import type { CoverStorage } from './cover-storage.ts';
import type { OpenLibraryClient } from './open-library.client.ts';

const SEARCH_LIMIT = 10;

interface Dependencies {
  bookRepository: BookRepository;
  openLibrary: OpenLibraryClient;
  coverStorage: CoverStorage;
  reviewWriter: ReviewWriter;
}

/** A result that lacks one of these leaves the reader in doubt about which book it is. */
const isComplete = ({ author, suggestedNumberOfPages, coverUrl }: BookResult): boolean =>
  Boolean(author && suggestedNumberOfPages && coverUrl);

/** The Open Library often lists the same work more than once, with small spelling differences. */
function withoutRepeatedWorks<Result extends BookResult>(results: Result[]): Result[] {
  const works = new Map<string, Result>();

  for (const result of results) {
    const work = `${normalizeText(result.title)}|${normalizeText(result.author ?? '')}`;
    if (!works.has(work)) works.set(work, result);
  }

  return [...works.values()];
}

export function createBookService({
  bookRepository,
  openLibrary,
  coverStorage,
  reviewWriter,
}: Dependencies) {
  async function ensureOpenLibraryIdIsFree(openLibraryId: string, bookId?: number): Promise<void> {
    const existing = await bookRepository.findByOpenLibraryId(openLibraryId);
    if (existing && existing.id !== bookId) {
      const message = `Este identificador já pertence ao livro "${existing.title}".`;
      throw new AppError('conflict', 'OPEN_LIBRARY_ID_IN_USE', message, {
        fields: { openLibraryId: message },
      });
    }
  }

  async function getBook(id: number): Promise<Book> {
    const book = await bookRepository.findById(id);
    if (!book) throw new AppError('notFound', 'BOOK_NOT_FOUND', 'Livro não encontrado.');
    return book;
  }

  /** Every new book goes through here, so none is left without a review. */
  async function createBook(data: BookData): Promise<Book> {
    const book = await bookRepository.create(data);
    reviewWriter.wake();
    return book;
  }

  /** Readers only choose covers that they have sent, never an address from another site. */
  function ensureWasUploaded(coverUrl: string): void {
    if (!coverStorage.owns(coverUrl)) {
      const message = 'Envie a imagem da capa novamente.';
      throw new AppError('validation', 'UNKNOWN_COVER', message, { fields: { coverUrl: message } });
    }
  }

  /** Deletes an uploaded cover once no book shows it. */
  async function discardCover(coverUrl: string | null): Promise<void> {
    if (!coverUrl || !coverStorage.owns(coverUrl)) return;
    if (await bookRepository.isCoverInUse(coverUrl)) return;
    await coverStorage.remove(coverUrl);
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

      const results = found.map(
        (book): BookResult => localById.get(book.openLibraryId) ?? { ...book, id: null },
      );

      return withoutRepeatedWorks(results.filter(isComplete));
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
      return sameWork ?? createBook(book);
    },

    /** Returns the address to be sent as `coverUrl` when saving a book. */
    async uploadCover(file: unknown): Promise<string> {
      return coverStorage.save(await prepareCover(file));
    },

    /**
     * Readers of the same work share one book, otherwise their comments would never meet. The
     * cover of a reader completes a book that has none, but never replaces the one it has.
     */
    async createManually(input: CreateBookInput): Promise<Book> {
      const { title, author, numberOfPages, coverUrl } = input;
      if (coverUrl) ensureWasUploaded(coverUrl);

      const sameWork = await bookRepository.findByTitleAndAuthor(title, author);
      if (!sameWork) {
        return createBook({
          title,
          author,
          coverUrl,
          suggestedNumberOfPages: numberOfPages,
          openLibraryId: null,
        });
      }

      if (coverUrl && !sameWork.coverUrl) return bookRepository.update(sameWork.id, { coverUrl });

      await discardCover(coverUrl);
      return sameWork;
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
      return createBook(data);
    },

    async update(id: number, changes: Partial<BookData>): Promise<Book> {
      const { coverUrl: previousCover } = await getBook(id);
      if (changes.openLibraryId) await ensureOpenLibraryIdIsFree(changes.openLibraryId, id);

      const book = await bookRepository.update(id, changes);
      if (book.coverUrl !== previousCover) await discardCover(previousCover);
      return book;
    },

    async remove(id: number): Promise<void> {
      const { coverUrl } = await getBook(id);
      await bookRepository.remove(id);
      await discardCover(coverUrl);
    },
  };
}

export type BookService = ReturnType<typeof createBookService>;
