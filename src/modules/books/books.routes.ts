import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { BookController } from './books.controller.ts';

export function createBookRoutes(controller: BookController, guards: Guards): Router {
  const router = Router();

  router.get('/books', guards.signedIn, controller.search);
  router.post('/books', guards.member, controller.createManually);
  router.get('/books/open-library', guards.signedIn, controller.searchOpenLibrary);
  router.post('/books/open-library', guards.member, controller.importFromOpenLibrary);

  router.get('/admin/books', guards.admin, controller.list);
  router.post('/admin/books', guards.admin, controller.create);
  router.patch('/admin/books/:id', guards.admin, controller.update);
  router.delete('/admin/books/:id', guards.admin, controller.remove);

  return router;
}
