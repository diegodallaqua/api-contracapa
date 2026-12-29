import { z } from 'zod';
import { id, pageNumber, paginated, requiredText, text } from '../../shared/validation.ts';

const title = requiredText(255, 'Informe o título do livro.');
const author = requiredText(255, 'Informe o autor do livro.');

/** Covers come from an HTTPS address or from the files published with the front end. */
const coverUrl = text(2_048).refine(
  (value) => /^\/(?!\/)/.test(value) || URL.parse(value)?.protocol === 'https:',
  'Informe um endereço que comece com https://.',
);

const openLibraryId = z
  .string()
  .regex(/^OL\d{1,20}W$/, 'Informe um identificador de obra da Open Library, como OL1003040W.');

export const searchQuery = z.object({ search: text(100).default('') });

export const openLibraryQuery = z.object({
  search: requiredText(100, 'Informe um título ou autor.'),
});

export const createBookSchema = z.object({
  title,
  author,
  numberOfPages: pageNumber,
  coverUrl: coverUrl.nullable().default(null),
});

export const uploadedCoverSchema = z.object({ coverUrl: z.string() });

export const importBookSchema = z.object({ openLibraryId });

export const saveBookSchema = z.object({
  title,
  author: author.nullable(),
  coverUrl: coverUrl.nullable(),
  openLibraryId: openLibraryId.nullable(),
  suggestedNumberOfPages: pageNumber.nullable(),
});

export const updateBookSchema = saveBookSchema.partial();

export const bookSchema = z.object({
  id,
  openLibraryId: z.string().nullable(),
  title: z.string(),
  author: z.string().nullable(),
  coverUrl: z.string().nullable(),
  suggestedNumberOfPages: z.int().nullable(),
});

/** Books that only exist in the Open Library have no id until someone adds them. */
export const bookResultSchema = bookSchema.extend({ id: id.nullable() });

export const bookListSchema = paginated(bookSchema);

export type Book = z.infer<typeof bookSchema>;
export type BookResult = z.infer<typeof bookResultSchema>;
export type BookData = Omit<Book, 'id'>;
export type CreateBookInput = z.infer<typeof createBookSchema>;
