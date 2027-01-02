import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { ReviewController } from './reviews.controller.ts';

export function createReviewRoutes(controller: ReviewController, guards: Guards): Router {
  const router = Router();

  router.get('/admin/books/:id/review', guards.admin, controller.show);
  router.post('/admin/books/:id/review', guards.admin, controller.rewrite);
  router.delete('/admin/books/:id/review', guards.admin, controller.hide);

  return router;
}
