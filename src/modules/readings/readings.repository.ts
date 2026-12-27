import type { PrismaClient } from '../../generated/prisma/client.ts';
import type { CreateReadingInput, Reading, ReadingOption } from './readings.schemas.ts';

const OPTIONS_LIMIT = 20;

const select = {
  id: true,
  numberOfPages: true,
  currentPage: true,
  updatedAt: true,
  book: { select: { id: true, title: true, author: true, coverUrl: true } },
} as const;

export function createReadingRepository(prisma: PrismaClient) {
  return {
    listByUser(userId: number): Promise<Reading[]> {
      return prisma.reading.findMany({
        where: { userId },
        select,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      });
    },

    findOwned(id: number, userId: number): Promise<Reading | null> {
      return prisma.reading.findFirst({ where: { id, userId }, select });
    },

    findByUserAndBook(userId: number, bookId: number): Promise<Reading | null> {
      return prisma.reading.findUnique({ where: { userId_bookId: { userId, bookId } }, select });
    },

    findById(id: number): Promise<Reading | null> {
      return prisma.reading.findUnique({ where: { id }, select });
    },

    create(data: CreateReadingInput & { userId: number }): Promise<Reading> {
      return prisma.reading.create({ data, select });
    },

    updateCurrentPage(id: number, currentPage: number): Promise<Reading> {
      return prisma.reading.update({ where: { id }, data: { currentPage }, select });
    },

    async restoreProgress(
      userId: number,
      shelf: { openLibraryId: string; currentPage: number }[],
    ): Promise<void> {
      const updatedAt = new Date();

      await prisma.$transaction(
        shelf.map(({ openLibraryId, currentPage }) =>
          prisma.reading.updateMany({
            where: { userId, book: { openLibraryId } },
            data: { currentPage, updatedAt },
          }),
        ),
      );
    },

    async listOptions(search: string): Promise<ReadingOption[]> {
      const contains = { contains: search, mode: 'insensitive' } as const;

      const rows = await prisma.reading.findMany({
        where: { OR: [{ user: { name: contains } }, { book: { title: contains } }] },
        select: {
          id: true,
          numberOfPages: true,
          user: { select: { name: true } },
          book: { select: { title: true } },
        },
        orderBy: [{ book: { title: 'asc' } }, { user: { name: 'asc' } }],
        take: OPTIONS_LIMIT,
      });

      return rows.map(({ id, numberOfPages, user, book }) => ({
        id,
        numberOfPages,
        readerName: user.name,
        bookTitle: book.title,
      }));
    },
  };
}

export type ReadingRepository = ReturnType<typeof createReadingRepository>;
