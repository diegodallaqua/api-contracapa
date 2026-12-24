import { z } from 'zod';
import { id, pageNumber, text } from '../../shared/validation.ts';
import { bookSchema } from '../books/books.schemas.ts';

export const createReadingSchema = z.object({ bookId: id, numberOfPages: pageNumber });

export const updateProgressSchema = z.object({ currentPage: pageNumber });

export const readingSchema = z.object({
  id,
  numberOfPages: z.int(),
  currentPage: z.int(),
  updatedAt: z.date(),
  book: bookSchema.pick({ id: true, title: true, author: true, coverUrl: true }),
});

/** Readings the admin panel offers when registering a comment. */
export const readingOptionSchema = z.object({
  id,
  readerName: z.string(),
  bookTitle: z.string(),
  numberOfPages: z.int(),
});

export const readingOptionsQuery = z.object({ search: text(100).default('') });

export type Reading = z.infer<typeof readingSchema>;
export type ReadingOption = z.infer<typeof readingOptionSchema>;
export type CreateReadingInput = z.infer<typeof createReadingSchema>;
