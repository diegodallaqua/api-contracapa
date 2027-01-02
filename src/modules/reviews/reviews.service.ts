import { AppError } from '../../shared/app-error.ts';
import type { DiscussionChannel } from '../comments/discussion-channel.ts';
import type { ReviewWriter } from './review-writer.ts';
import type { ReviewRepository } from './reviews.repository.ts';
import type { Review } from './reviews.schemas.ts';

interface Dependencies {
  reviewRepository: ReviewRepository;
  reviewWriter: ReviewWriter;
  discussionChannel: DiscussionChannel;
}

/** What administrators can do about the text that the LLM wrote for a book. */
export function createReviewService({
  reviewRepository,
  reviewWriter,
  discussionChannel,
}: Dependencies) {
  async function getReview(bookId: number): Promise<Review> {
    const review = await reviewRepository.findByBook(bookId);
    if (!review) throw new AppError('notFound', 'BOOK_NOT_FOUND', 'Livro não encontrado.');
    return review;
  }

  return {
    getReview,

    /** The old text leaves the page of the book at once, because something may be wrong with it. */
    async rewrite(bookId: number): Promise<void> {
      await getReview(bookId);
      await reviewRepository.restart(bookId);
      discussionChannel.notify(bookId);
      reviewWriter.wake();
    },

    async hide(bookId: number): Promise<void> {
      await getReview(bookId);
      await reviewRepository.hide(bookId);
      discussionChannel.notify(bookId);
    },
  };
}

export type ReviewService = ReturnType<typeof createReviewService>;
