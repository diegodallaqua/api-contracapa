import { raw, Router, type RequestHandler } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { BookController } from './books.controller.ts';
import { COVER_TYPES, MAX_COVER_SIZE } from './cover-image.ts';

export function createBookRoutes(
  controller: BookController,
  guards: Guards,
  bookRateLimit: RequestHandler,
  uploadRateLimit: RequestHandler,
): Router {
  const router = Router();
  const readImage = raw({ type: COVER_TYPES, limit: MAX_COVER_SIZE });

  router.get('/books', guards.signedIn, controller.search);
  router.post('/books', guards.member, bookRateLimit, controller.createManually);
  router.get('/books/open-library', guards.signedIn, controller.searchOpenLibrary);
  router.post(
    '/books/open-library',
    guards.member,
    bookRateLimit,
    controller.importFromOpenLibrary,
  );
  router.post('/books/covers', guards.member, uploadRateLimit, readImage, controller.uploadCover);

  router.get('/admin/books', guards.admin, controller.list);
  router.post('/admin/books', guards.admin, controller.create);
  router.patch('/admin/books/:id', guards.admin, controller.update);
  router.delete('/admin/books/:id', guards.admin, controller.remove);

  return router;
}
