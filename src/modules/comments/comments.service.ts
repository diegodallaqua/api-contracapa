import { AppError } from '../../shared/app-error.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { User } from '../users/user.ts';
import type { CommentRepository, StoredComment } from './comments.repository.ts';
import type {
  CommentDto,
  CommentListQuery,
  CreateAnyCommentInput,
  Discussion,
  SaveCommentInput,
} from './comments.schemas.ts';
import { calculatePosition, createViewer, isUnlocked } from './spoiler-rule.ts';

interface Dependencies {
  commentRepository: CommentRepository;
  readingRepository: ReadingRepository;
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

export function createCommentService({ commentRepository, readingRepository }: Dependencies) {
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

  return {
    /** The progress always comes from the database, never from the client. */
    async getDiscussion({ id: userId, type }: User, readingId: number): Promise<Discussion> {
      const reading = await getOwnReading(userId, readingId);
      const viewer = createViewer(userId, reading);

      const comments = await commentRepository.listByBook(reading.book.id, userId, {
        // Visitors open the demo without an account, so it leaves out what real readers wrote.
        onlyFictional: type === 'demo',
      });
      const notReported = comments.filter((comment) => !comment.isReportedByViewer);
      const unlocked = notReported.filter((comment) => isUnlocked(comment, viewer));

      return {
        comments: unlocked.map((comment) => toCommentDto(comment, userId)),
        lockedCount: notReported.length - unlocked.length,
      };
    },

    async publish(userId: number, readingId: number, input: SaveCommentInput) {
      const { numberOfPages } = await getOwnReading(userId, readingId);
      const data = placeComment(input, numberOfPages);
      return toCommentDto(await commentRepository.create(readingId, data, userId), userId);
    },

    async updateOwn(userId: number, commentId: number, input: SaveCommentInput) {
      const { numberOfPages } = await getOwnComment(userId, commentId);
      const data = placeComment(input, numberOfPages);
      return toCommentDto(await commentRepository.update(commentId, data, userId), userId);
    },

    async removeOwn(userId: number, commentId: number): Promise<void> {
      await getOwnComment(userId, commentId);
      await commentRepository.remove(commentId);
    },

    listForModeration(query: CommentListQuery) {
      return commentRepository.listForModeration(query);
    },

    async createForReading(adminId: number, { readingId, ...input }: CreateAnyCommentInput) {
      const reading = await readingRepository.findById(readingId);
      if (!reading) throw new AppError('notFound', 'READING_NOT_FOUND', 'Leitura não encontrada.');

      const data = placeComment(input, reading.numberOfPages);
      return toCommentDto(await commentRepository.create(readingId, data, adminId), adminId);
    },

    async updateAny(adminId: number, commentId: number, input: SaveCommentInput) {
      const { numberOfPages } = await getComment(commentId, adminId);
      const data = placeComment(input, numberOfPages);
      return toCommentDto(await commentRepository.update(commentId, data, adminId), adminId);
    },

    async removeAny(adminId: number, commentId: number): Promise<void> {
      await getComment(commentId, adminId);
      await commentRepository.remove(commentId);
    },
  };
}

export type CommentService = ReturnType<typeof createCommentService>;
