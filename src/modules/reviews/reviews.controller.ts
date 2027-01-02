import type { RequestHandler } from 'express';
import { idParam, parse } from '../../shared/validation.ts';
import type { ReviewService } from './reviews.service.ts';

export function createReviewController(reviewService: ReviewService) {
  return {
    show: async (req, res) => {
      res.json(await reviewService.getReview(parse(idParam, req.params).id));
    },

    rewrite: async (req, res) => {
      await reviewService.rewrite(parse(idParam, req.params).id);
      res.status(204).end();
    },

    hide: async (req, res) => {
      await reviewService.hide(parse(idParam, req.params).id);
      res.status(204).end();
    },
  } satisfies Record<string, RequestHandler>;
}

export type ReviewController = ReturnType<typeof createReviewController>;
