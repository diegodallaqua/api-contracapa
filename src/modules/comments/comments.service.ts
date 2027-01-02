import { AppError } from '../../shared/app-error.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { Reading } from '../readings/readings.schemas.ts';
import type { ReviewRepository } from '../reviews/reviews.repository.ts';
import type { User } from '../users/user.ts';
import type { CommentRepository, StoredComment } from './comments.repository.ts';
import type {
  CommentDto,
  CommentListQuery,
  CreateAnyCommentInput,
  Discussion,
  SaveCommentInput,
} from './comments.schemas.ts';
import type { DiscussionChannel } from './discussion-channel.ts';
import { calculatePosition, createViewer, isUnlocked } from './spoiler-rule.ts';

interface Dependencies {
  commentRepository: CommentRepository;
  readingRepository: ReadingRepository;
  reviewRepository: ReviewRepository;
  discussionChannel: DiscussionChannel;
}

/** Places the comment in the book, checking the page against the author's edition. */
function placeComment({ page, text }: SaveCommentInput, numberOfPages: number) {
  if (page > numberOfPages) {
    const message = `Informe uma página válida entre 1 e ${numberOfPages}.`;
    throw new AppError('validation', 'PAGE_OUT_OF_RANGE', message, { fields: { page: message } });
  }

  return { page, text, position: calculatePosition(page, numberOfPages) };
}

const toCommentDto = (comment: StoredComment, viewerId: number): CommentDto => ({
  id: comment.id,
  authorName: comment.authorName,
  isOwn: comment.authorId === viewerId,
  page: comment.page,
  position: comment.position,
  text: comment.text,
  createdAt: comment.createdAt,
});

export function createCommentService({
  commentRepository,
  readingRepository,
  reviewRepository,
  discussionChannel,
}: Dependencies) {
  async function getOwnReading(userId: number, readingId: number) {
    const reading = await readingRepository.findOwned(readingId, userId);
    if (!reading) {
      throw new AppError('notFound', 'READING_NOT_FOUND', 'Este livro não está na sua estante.');
    }
    return reading;
  }

  async function getComment(commentId: number, viewerId: number): Promise<StoredComment> {
    const comment = await commentRepository.findById(commentId, viewerId);
    if (!comment) {
      throw new AppError('notFound', 'COMMENT_NOT_FOUND', 'Comentário não encontrado.');
    }
    return comment;
  }

  async function getOwnComment(userId: number, commentId: number): Promise<StoredComment> {
    const comment = await getComment(commentId, userId);
    if (comment.authorId !== userId) {
      throw new AppError(
        'forbidden',
        'NOT_THE_AUTHOR',
        'Você só pode alterar os próprios comentários.',
      );
    }
    return comment;
  }

  // Every change goes through these three functions, so no reader is left with an old discussion.

  async function create(viewerId: number, reading: Reading, input: SaveCommentInput) {
    const data = placeComment(input, reading.numberOfPages);
    const comment = await commentRepository.create(reading.id, data, viewerId);
    discussionChannel.notify(comment.bookId);
    return toCommentDto(comment, viewerId);
  }

  async function update(viewerId: number, comment: StoredComment, input: SaveCommentInput) {
    const data = placeComment(input, comment.numberOfPages);
    const updated = await commentRepository.update(comment.id, data, viewerId);
    discussionChannel.notify(comment.bookId);
    return toCommentDto(updated, viewerId);
  }

  async function remove({ id, bookId }: StoredComment): Promise<void> {
    await commentRepository.remove(id);
    discussionChannel.notify(bookId);
  }

  return {
    /** The progress always comes from the database, never from the client. */
    async getDiscussion({ id: userId, type }: User, readingId: number): Promise<Discussion> {
      const reading = await getOwnReading(userId, readingId);
      const viewer = createViewer(userId, reading);

      const [review, comments] = await Promise.all([
        reviewRepository.findReady(reading.book.id),
        commentRepository.listByBook(reading.book.id, userId, {
          // Visitors open the demo without an account, so it leaves out what real readers wrote.
          onlyFictional: type === 'demo',
        }),
      ]);
      const notReported = comments.filter((comment) => !comment.isReportedByViewer);
      const unlocked = notReported.filter((comment) => isUnlocked(comment, viewer));

      return {
        review,
        comments: unlocked.map((comment) => toCommentDto(comment, userId)),
        lockedCount: notReported.length - unlocked.length,
      };
    },

    /** Finds the book whose discussion this reader can follow. */
    async getDiscussedBook(userId: number, readingId: number): Promise<number> {
      const { book } = await getOwnReading(userId, readingId);
      return book.id;
    },

    async publish(userId: number, readingId: number, input: SaveCommentInput) {
      return create(userId, await getOwnReading(userId, readingId), input);
    },

    async updateOwn(userId: number, commentId: number, input: SaveCommentInput) {
      return update(userId, await getOwnComment(userId, commentId), input);
    },

    async removeOwn(userId: number, commentId: number): Promise<void> {
      await remove(await getOwnComment(userId, commentId));
    },

    listForModeration(query: CommentListQuery) {
      return commentRepository.listForModeration(query);
    },

    async createForReading(adminId: number, { readingId, ...input }: CreateAnyCommentInput) {
      const reading = await readingRepository.findById(readingId);
      if (!reading) throw new AppError('notFound', 'READING_NOT_FOUND', 'Leitura não encontrada.');

      return create(adminId, reading, input);
    },

    async updateAny(adminId: number, commentId: number, input: SaveCommentInput) {
      return update(adminId, await getComment(commentId, adminId), input);
    },

    async removeAny(adminId: number, commentId: number): Promise<void> {
      await remove(await getComment(commentId, adminId));
    },
  };
}

export type CommentService = ReturnType<typeof createCommentService>;
