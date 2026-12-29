import type { RequestHandler } from 'express';
import { idParam, listQuery, PAGE_SIZE, parse } from '../../shared/validation.ts';
import {
  createBookSchema,
  importBookSchema,
  openLibraryQuery,
  saveBookSchema,
  searchQuery,
  updateBookSchema,
} from './books.schemas.ts';
import type { BookService } from './books.service.ts';

export function createBookController(bookService: BookService) {
  return {
    search: async (req, res) => {
      res.json(await bookService.search(parse(searchQuery, req.query).search));
    },

    searchOpenLibrary: async (req, res) => {
      const { search } = parse(openLibraryQuery, req.query);
      res.json(await bookService.searchOpenLibrary(search));
    },

    importFromOpenLibrary: async (req, res) => {
      const { openLibraryId } = parse(importBookSchema, req.body);
      res.status(201).json(await bookService.importFromOpenLibrary(openLibraryId));
    },

    uploadCover: async (req, res) => {
      res.status(201).json({ coverUrl: await bookService.uploadCover(req.body) });
    },

    createManually: async (req, res) => {
      res.status(201).json(await bookService.createManually(parse(createBookSchema, req.body)));
    },

    list: async (req, res) => {
      const query = parse(listQuery, req.query);
      const { items, total } = await bookService.list(query);
      res.json({ items, total, page: query.page, pageSize: PAGE_SIZE });
    },

    create: async (req, res) => {
      res.status(201).json(await bookService.create(parse(saveBookSchema, req.body)));
    },

    update: async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(await bookService.update(id, parse(updateBookSchema, req.body)));
    },

    remove: async (req, res) => {
      await bookService.remove(parse(idParam, req.params).id);
      res.status(204).end();
    },
  } satisfies Record<string, RequestHandler>;
}

export type BookController = ReturnType<typeof createBookController>;
