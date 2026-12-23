import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { UserController } from './users.controller.ts';

export function createUserRoutes(controller: UserController, guards: Guards): Router {
  const router = Router();

  router.delete('/users/me', guards.member, controller.removeMe);

  router.get('/admin/users', guards.admin, controller.list);
  router.post('/admin/users', guards.admin, controller.create);
  router.patch('/admin/users/:id', guards.admin, controller.update);
  router.delete('/admin/users/:id', guards.admin, controller.remove);

  return router;
}
