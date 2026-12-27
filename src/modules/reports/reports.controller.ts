import type { RequestHandler } from 'express';
import { idParam, parse } from '../../shared/validation.ts';
import { currentUser } from '../auth/guards.ts';
import type { ReportService } from './reports.service.ts';

export function createReportController(reportService: ReportService) {
  return {
    create: async (req, res) => {
      await reportService.reportSpoiler(currentUser(req).id, parse(idParam, req.params).id);
      res.status(204).end();
    },

    dismiss: async (req, res) => {
      await reportService.dismissReports(parse(idParam, req.params).id);
      res.status(204).end();
    },
  } satisfies Record<string, RequestHandler>;
}

export type ReportController = ReturnType<typeof createReportController>;
