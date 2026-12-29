import type { Prisma, PrismaClient } from '../../generated/prisma/client.ts';
import { PAGE_SIZE } from '../../shared/validation.ts';
import { FICTIONAL_EMAIL_SUFFIX } from '../users/user.ts';
import type { CommentListQuery, ModeratedComment } from './comments.schemas.ts';
import type { PlacedComment } from './spoiler-rule.ts';

export interface StoredComment extends PlacedComment {
  id: number;
  bookId: number;
  numberOfPages: number;
  authorName: string;
  page: number;
  text: string;
  createdAt: Date;
}

export interface CommentData {
  page: number;
  position: number;
  text: string;
}

const includeFor = (viewerId: number) => ({
  reading: { include: { user: { select: { name: true } } } },
  reports: { where: { userId: viewerId }, select: { id: true } },
});

type CommentRow = Prisma.CommentGetPayload<{ include: ReturnType<typeof includeFor> }>;

const toStoredComment = ({ reading, reports, position, ...row }: CommentRow): StoredComment => ({
  id: row.id,
  page: row.page,
  text: row.text,
  createdAt: row.createdAt,
  position: position.toNumber(),
  bookId: reading.bookId,
  numberOfPages: reading.numberOfPages,
  authorId: reading.userId,
  authorName: reading.user.name,
  isReportedByViewer: reports.length > 0,
});

export function createCommentRepository(prisma: PrismaClient) {
  return {
    /**
     * Every comment of the book, or only those of the fictional accounts, in reading order. Hiding
     * spoilers is up to the service.
     */
    async listByBook(
      bookId: number,
      viewerId: number,
      { onlyFictional }: { onlyFictional: boolean },
    ): Promise<StoredComment[]> {
      const rows = await prisma.comment.findMany({
        where: {
          reading: {
            bookId,
            ...(onlyFictional && { user: { email: { endsWith: FICTIONAL_EMAIL_SUFFIX } } }),
          },
        },
        include: includeFor(viewerId),
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toStoredComment);
    },

    async findById(id: number, viewerId: number): Promise<StoredComment | null> {
      const row = await prisma.comment.findUnique({
        where: { id },
        include: includeFor(viewerId),
      });
      return row && toStoredComment(row);
    },

    async create(readingId: number, data: CommentData, viewerId: number): Promise<StoredComment> {
      return toStoredComment(
        await prisma.comment.create({
          data: { ...data, readingId },
          include: includeFor(viewerId),
        }),
      );
    },

    async update(id: number, data: CommentData, viewerId: number): Promise<StoredComment> {
      return toStoredComment(
        await prisma.comment.update({ where: { id }, data, include: includeFor(viewerId) }),
      );
    },

    async remove(id: number): Promise<void> {
      await prisma.$transaction([
        prisma.report.deleteMany({ where: { commentId: id } }),
        prisma.comment.delete({ where: { id } }),
      ]);
    },

    async listForModeration({
      search,
      reported,
      page,
    }: CommentListQuery): Promise<{ items: ModeratedComment[]; total: number }> {
      const contains = { contains: search, mode: 'insensitive' } as const;
      const where: Prisma.CommentWhereInput = {
        OR: [
          { text: contains },
          { reading: { user: { name: contains } } },
          { reading: { book: { title: contains } } },
        ],
        ...(reported && { reports: { some: {} } }),
      };

      const [rows, total] = await Promise.all([
        prisma.comment.findMany({
          where,
          include: {
            reading: {
              include: { user: { select: { name: true } }, book: { select: { title: true } } },
            },
            _count: { select: { reports: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
        prisma.comment.count({ where }),
      ]);

      const items = rows.map(({ reading, position, _count, ...row }) => ({
        id: row.id,
        page: row.page,
        text: row.text,
        createdAt: row.createdAt,
        position: position.toNumber(),
        reportCount: _count.reports,
        reading: {
          id: reading.id,
          numberOfPages: reading.numberOfPages,
          readerName: reading.user.name,
          bookTitle: reading.book.title,
        },
      }));

      return { items, total };
    },
  };
}

export type CommentRepository = ReturnType<typeof createCommentRepository>;
