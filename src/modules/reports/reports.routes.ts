import { Router } from 'express';
import type { Guards } from '../auth/guards.ts';
import type { ReportController } from './reports.controller.ts';

export function createReportRoutes(controller: ReportController, guards: Guards): Router {
  const router = Router();

  router.post('/comments/:id/reports', guards.member, controller.create);
  router.delete('/admin/comments/:id/reports', guards.admin, controller.dismiss);

  return router;
}
