import { z } from 'zod';
import { id, listQuery, pageNumber, paginated, requiredText } from '../../shared/validation.ts';
import { readingOptionSchema } from '../readings/readings.schemas.ts';

const MAX_COMMENT_LENGTH = 2_000;

export const saveCommentSchema = z.object({
  page: pageNumber,
  text: requiredText(MAX_COMMENT_LENGTH, 'Escreva seu comentário antes de publicar.'),
});

export const createAnyCommentSchema = saveCommentSchema.extend({ readingId: id });

export const commentListQuery = listQuery.extend({
  reported: z.stringbool().default(false),
});

export const commentSchema = z.object({
  id,
  authorName: z.string(),
  isOwn: z.boolean(),
  page: z.int(),
  position: z.number().min(0).max(1),
  text: z.string(),
  createdAt: z.date(),
});

/** Locked comments are only counted: nothing about them can reach the browser. */
export const discussionSchema = z.object({
  /** Written by an LLM, without spoilers. Nobody sees it before it is ready. */
  review: z.object({ text: z.string() }).nullable(),
  comments: z.array(commentSchema),
  lockedCount: z.int(),
});

export const moderatedCommentSchema = z.object({
  id,
  reading: readingOptionSchema,
  page: z.int(),
  position: z.number().min(0).max(1),
  text: z.string(),
  createdAt: z.date(),
  reportCount: z.int(),
});

export const moderatedCommentListSchema = paginated(moderatedCommentSchema);

export type SaveCommentInput = z.infer<typeof saveCommentSchema>;
export type CreateAnyCommentInput = z.infer<typeof createAnyCommentSchema>;
export type CommentListQuery = z.infer<typeof commentListQuery>;
export type CommentDto = z.infer<typeof commentSchema>;
export type Discussion = z.infer<typeof discussionSchema>;
export type ModeratedComment = z.infer<typeof moderatedCommentSchema>;
