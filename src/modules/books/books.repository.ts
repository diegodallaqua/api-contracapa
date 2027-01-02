import { Prisma, type PrismaClient } from '../../generated/prisma/client.ts';
import { normalizedSql, normalizeText, toLikePatterns } from '../../shared/search-text.ts';
import type { Book, BookData } from './books.schemas.ts';

interface SearchOptions {
  search: string;
  limit: number;
  offset?: number;
}

const columns = Prisma.sql`
  id,
  open_library_id AS "openLibraryId",
  title,
  author,
  cover_url AS "coverUrl",
  suggested_number_of_pages AS "suggestedNumberOfPages"`;

const matches = (search: string) =>
  Prisma.sql`${normalizedSql(Prisma.sql`concat_ws(' ', title, author)`)} LIKE ALL (${toLikePatterns(search)}::text[])`;

export function createBookRepository(prisma: PrismaClient) {
  return {
    /** The books with more readers in the club come first. */
    search({ search, limit, offset = 0 }: SearchOptions): Promise<Book[]> {
      return prisma.$queryRaw<Book[]>`
        SELECT ${columns}
        FROM book
        WHERE ${matches(search)}
        ORDER BY (SELECT count(*) FROM reading WHERE reading.book_id = book.id) DESC, id
        LIMIT ${limit} OFFSET ${offset}`;
    },

    async count(search: string): Promise<number> {
      const [row] = await prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM book WHERE ${matches(search)}`;
      return row?.total ?? 0;
    },

    findById(id: number): Promise<Book | null> {
      return prisma.book.findUnique({ where: { id } });
    },

    findByOpenLibraryId(openLibraryId: string): Promise<Book | null> {
      return prisma.book.findUnique({ where: { openLibraryId } });
    },

    findManyByOpenLibraryId(openLibraryIds: string[]): Promise<Book[]> {
      return prisma.book.findMany({ where: { openLibraryId: { in: openLibraryIds } } });
    },

    /** Ignores case and accents, so the same work is not registered twice. */
    async findByTitleAndAuthor(title: string, author: string | null): Promise<Book | null> {
      const [book] = await prisma.$queryRaw<Book[]>`
        SELECT ${columns}
        FROM book
        WHERE ${normalizedSql(Prisma.sql`title`)} = ${normalizeText(title)}
          AND ${normalizedSql(Prisma.sql`coalesce(author, '')`)} = ${normalizeText(author ?? '')}
        ORDER BY id
        LIMIT 1`;
      return book ?? null;
    },

    async isCoverInUse(coverUrl: string): Promise<boolean> {
      return (await prisma.book.count({ where: { coverUrl } })) > 0;
    },

    /** The book enters the queue of the reviews together with the catalog. */
    create(data: BookData): Promise<Book> {
      return prisma.book.create({ data: { ...data, review: { create: {} } } });
    },

    update(id: number, data: Partial<BookData>): Promise<Book> {
      return prisma.book.update({ where: { id }, data });
    },

    /** Removes the book from every shelf, with its review, its comments and their reports. */
    async remove(id: number): Promise<void> {
      await prisma.$transaction([
        prisma.report.deleteMany({ where: { comment: { reading: { bookId: id } } } }),
        prisma.comment.deleteMany({ where: { reading: { bookId: id } } }),
        prisma.reading.deleteMany({ where: { bookId: id } }),
        prisma.bookReview.deleteMany({ where: { bookId: id } }),
        prisma.book.delete({ where: { id } }),
      ]);
    },
  };
}

export type BookRepository = ReturnType<typeof createBookRepository>;
