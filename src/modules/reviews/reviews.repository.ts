import type { PrismaClient } from '../../generated/prisma/client.ts';
import type { Review } from './reviews.schemas.ts';

export interface PendingReview {
  bookId: number;
  /** Texts that were refused. */
  attempts: number;
  book: { title: string; author: string | null; openLibraryId: string | null };
}

export type ReviewChanges = Partial<Review> & { attempts?: number };

export function createReviewRepository(prisma: PrismaClient) {
  /** Leaves alone what was deleted or hidden while the LLM was writing. */
  async function updatePending(
    bookId: number,
    data: ReviewChanges & { nextAttemptAt?: Date },
  ): Promise<void> {
    await prisma.bookReview.updateMany({ where: { bookId, status: 'pending' }, data });
  }

  return {
    findByBook(bookId: number): Promise<Review | null> {
      return prisma.bookReview.findUnique({
        where: { bookId },
        select: { status: true, text: true, llmModel: true },
      });
    },

    /** The only one that readers can see. */
    async findReady(bookId: number): Promise<{ text: string } | null> {
      const review = await prisma.bookReview.findUnique({
        where: { bookId, status: 'ready' },
        select: { text: true },
      });
      return review?.text ? { text: review.text } : null;
    },

    /** Goes back to the end of the queue at once: a book that always fails does not hold others. */
    async takeNextPending(): Promise<PendingReview | null> {
      const review = await prisma.bookReview.findFirst({
        where: { status: 'pending' },
        select: {
          bookId: true,
          attempts: true,
          book: { select: { title: true, author: true, openLibraryId: true } },
        },
        orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      });

      if (review) await updatePending(review.bookId, { nextAttemptAt: new Date() });
      return review;
    },

    updatePending,

    /** Puts the book in the queue as if it had just been added. */
    async restart(bookId: number): Promise<void> {
      await prisma.bookReview.update({
        where: { bookId },
        data: {
          status: 'pending',
          text: null,
          llmModel: null,
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      });
    },

    async hide(bookId: number): Promise<void> {
      await prisma.bookReview.update({ where: { bookId }, data: { status: 'hidden' } });
    },
  };
}

export type ReviewRepository = ReturnType<typeof createReviewRepository>;
