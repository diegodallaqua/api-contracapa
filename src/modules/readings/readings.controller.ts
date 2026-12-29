import type { RequestHandler } from 'express';
import { idParam, parse } from '../../shared/validation.ts';
import { currentUser } from '../auth/guards.ts';
import {
  createReadingSchema,
  readingOptionsQuery,
  updateProgressSchema,
} from './readings.schemas.ts';
import type { ReadingService } from './readings.service.ts';

export function createReadingController(readingService: ReadingService) {
  return {
    list: async (req, res) => {
      res.json(await readingService.listShelf(currentUser(req).id));
    },

    show: async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await readingService.getOwned(currentUser(req).id, id));
    },

    create: async (req, res) => {
      const input = parse(createReadingSchema, req.body);
      res.status(201).json(await readingService.addToShelf(currentUser(req).id, input));
    },

    updateProgress: async (req, res) => {
      const { id } = parse(idParam, req.params);
      const { currentPage } = parse(updateProgressSchema, req.body);
      res.json(await readingService.updateProgress(currentUser(req).id, id, currentPage));
    },

    listOptions: async (req, res) => {
      res.json(await readingService.listOptions(parse(readingOptionsQuery, req.query).search));
    },
  } satisfies Record<string, RequestHandler>;
}

export type ReadingController = ReturnType<typeof createReadingController>;
