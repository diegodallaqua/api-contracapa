import { Router, type RequestHandler } from 'express';
import type { AuthController } from './auth.controller.ts';

export function createAuthRoutes(controller: AuthController, rateLimit: RequestHandler): Router {
  const router = Router();

  router.post('/auth/register', rateLimit, controller.register);
  router.post('/auth/login', rateLimit, controller.login);
  router.post('/auth/demo', rateLimit, controller.startDemo);
  router.post('/auth/logout', controller.logout);
  router.get('/auth/session', controller.getSession);

  return router;
}
