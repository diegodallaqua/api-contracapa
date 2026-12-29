import { AppError } from '../../shared/app-error.ts';
import type { BookRepository } from '../books/books.repository.ts';
import type { ReadingRepository } from './readings.repository.ts';
import type { CreateReadingInput, Reading, ReadingOption } from './readings.schemas.ts';

interface Dependencies {
  readingRepository: ReadingRepository;
  bookRepository: BookRepository;
}

export function createReadingService({ readingRepository, bookRepository }: Dependencies) {
  async function getOwned(userId: number, readingId: number): Promise<Reading> {
    const reading = await readingRepository.findOwned(readingId, userId);
    if (!reading) {
      throw new AppError('notFound', 'READING_NOT_FOUND', 'Este livro não está na sua estante.');
    }
    return reading;
  }

  return {
    getOwned,

    listShelf(userId: number): Promise<Reading[]> {
      return readingRepository.listByUser(userId);
    },

    async addToShelf(userId: number, { bookId, numberOfPages }: CreateReadingInput) {
      if (!(await bookRepository.findById(bookId))) {
        throw new AppError('notFound', 'BOOK_NOT_FOUND', 'Livro não encontrado.');
      }
      if (await readingRepository.findByUserAndBook(userId, bookId)) {
        throw new AppError(
          'conflict',
          'BOOK_ALREADY_ON_SHELF',
          'Este livro já está na sua estante.',
        );
      }

      return readingRepository.create({ userId, bookId, numberOfPages });
    },

    async updateProgress(userId: number, readingId: number, currentPage: number) {
      const { numberOfPages } = await getOwned(userId, readingId);

      if (currentPage > numberOfPages) {
        const message = `Informe uma página válida entre 1 e ${numberOfPages} para esta edição.`;
        throw new AppError('validation', 'PAGE_OUT_OF_RANGE', message, {
          fields: { currentPage: message },
        });
      }

      return readingRepository.updateCurrentPage(readingId, currentPage);
    },

    listOptions(search: string): Promise<ReadingOption[]> {
      return readingRepository.listOptions(search);
    },
  };
}

export type ReadingService = ReturnType<typeof createReadingService>;
