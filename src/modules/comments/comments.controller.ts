import type { RequestHandler } from 'express';
import { idParam, PAGE_SIZE, parse } from '../../shared/validation.ts';
import { currentUser } from '../auth/guards.ts';
import { commentListQuery, createAnyCommentSchema, saveCommentSchema } from './comments.schemas.ts';
import type { CommentService } from './comments.service.ts';
import type { DiscussionChannel } from './discussion-channel.ts';

export function createCommentController(
  commentService: CommentService,
  discussionChannel: DiscussionChannel,
) {
  return {
    listByReading: async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await commentService.getDiscussion(currentUser(req), id));
    },

    follow: async (req, res) => {
      const { id } = parse(idParam, req.params);
      const bookId = await commentService.getDiscussedBook(currentUser(req).id, id);
      discussionChannel.connect(bookId, res);
    },

    publish: async (req, res) => {
      const { id } = parse(idParam, req.params);
      const input = parse(saveCommentSchema, req.body);
      res.status(201).json(await commentService.publish(currentUser(req).id, id, input));
    },

    updateOwn: async (req, res) => {
      const { id } = parse(idParam, req.params);
      const input = parse(saveCommentSchema, req.body);
      res.json(await commentService.updateOwn(currentUser(req).id, id, input));
    },

    removeOwn: async (req, res) => {
      await commentService.removeOwn(currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    },

    listForModeration: async (req, res) => {
      const query = parse(commentListQuery, req.query);
      const { items, total } = await commentService.listForModeration(query);
      res.json({ items, total, page: query.page, pageSize: PAGE_SIZE });
    },

    createForReading: async (req, res) => {
      const input = parse(createAnyCommentSchema, req.body);
      res.status(201).json(await commentService.createForReading(currentUser(req).id, input));
    },

    updateAny: async (req, res) => {
      const { id } = parse(idParam, req.params);
      const input = parse(saveCommentSchema, req.body);
      res.json(await commentService.updateAny(currentUser(req).id, id, input));
    },

    removeAny: async (req, res) => {
      await commentService.removeAny(currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    },
  } satisfies Record<string, RequestHandler>;
}

export type CommentController = ReturnType<typeof createCommentController>;
