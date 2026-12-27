import { AppError } from '../../shared/app-error.ts';
import type { CommentRepository } from '../comments/comments.repository.ts';
import { createViewer, isUnlocked } from '../comments/spoiler-rule.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { ReportRepository } from './reports.repository.ts';

interface Dependencies {
  reportRepository: ReportRepository;
  commentRepository: CommentRepository;
  readingRepository: ReadingRepository;
}

export function createReportService({
  reportRepository,
  commentRepository,
  readingRepository,
}: Dependencies) {
  return {
    /** Reporting hides the comment from whoever reported it until an administrator reviews it. */
    async reportSpoiler(userId: number, commentId: number): Promise<void> {
      const comment = await commentRepository.findById(commentId, userId);
      const reading =
        comment && (await readingRepository.findByUserAndBook(userId, comment.bookId));

      // A locked comment answers as if it did not exist, so its presence is not revealed either.
      if (!comment || !reading || !isUnlocked(comment, createViewer(userId, reading))) {
        throw new AppError('notFound', 'COMMENT_NOT_FOUND', 'Comentário não encontrado.');
      }
      if (comment.authorId === userId) {
        throw new AppError(
          'forbidden',
          'OWN_COMMENT',
          'Você não pode denunciar o próprio comentário.',
        );
      }
      if (comment.isReportedByViewer) {
        throw new AppError('conflict', 'ALREADY_REPORTED', 'Você já denunciou este comentário.');
      }

      await reportRepository.create(commentId, userId);
    },

    /** Ends the review of a comment that is not a spoiler: it becomes visible again. */
    async dismissReports(commentId: number): Promise<void> {
      await reportRepository.removeByComment(commentId);
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
