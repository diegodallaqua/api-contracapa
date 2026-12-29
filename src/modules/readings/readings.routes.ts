import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { ReadingController } from './readings.controller.ts';

export function createReadingRoutes(controller: ReadingController, guards: Guards): Router {
  const router = Router();

  router.get('/readings', guards.signedIn, controller.list);
  router.post('/readings', guards.member, controller.create);
  router.get('/readings/:id', guards.signedIn, controller.show);
  router.patch('/readings/:id', guards.signedIn, controller.updateProgress);

  router.get('/admin/readings', guards.admin, controller.listOptions);

  return router;
}
