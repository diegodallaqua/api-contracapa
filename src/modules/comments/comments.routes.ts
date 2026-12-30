import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { CommentController } from './comments.controller.ts';

export function createCommentRoutes(controller: CommentController, guards: Guards): Router {
  const router = Router();

  router.get('/readings/:id/comments', guards.signedIn, controller.listByReading);
  router.get('/readings/:id/comments/events', guards.signedIn, controller.follow);
  router.post('/readings/:id/comments', guards.member, controller.publish);
  router.patch('/comments/:id', guards.member, controller.updateOwn);
  router.delete('/comments/:id', guards.member, controller.removeOwn);

  router.get('/admin/comments', guards.admin, controller.listForModeration);
  router.post('/admin/comments', guards.admin, controller.createForReading);
  router.patch('/admin/comments/:id', guards.admin, controller.updateAny);
  router.delete('/admin/comments/:id', guards.admin, controller.removeAny);

  return router;
}
