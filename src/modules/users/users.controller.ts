import type { RequestHandler } from 'express';
import { idParam, listQuery, PAGE_SIZE, parse } from '../../shared/validation.ts';
import { currentUser } from '../auth/guards.ts';
import { createUserSchema, toUserDto, updateUserSchema } from './users.schemas.ts';
import type { UserService } from './users.service.ts';

export function createUserController(userService: UserService) {
  return {
    removeMe: async (req, res) => {
      await userService.remove(currentUser(req).id);
      res.status(204).end();
    },

    list: async (req, res) => {
      const query = parse(listQuery, req.query);
      const { items, total } = await userService.list(query);
      res.json({ items: items.map(toUserDto), total, page: query.page, pageSize: PAGE_SIZE });
    },

    create: async (req, res) => {
      const user = await userService.create(parse(createUserSchema, req.body));
      res.status(201).json(toUserDto(user));
    },

    update: async (req, res) => {
      const { id } = parse(idParam, req.params);
      res.json(toUserDto(await userService.update(id, parse(updateUserSchema, req.body))));
    },

    remove: async (req, res) => {
      await userService.remove(parse(idParam, req.params).id);
      res.status(204).end();
    },
  } satisfies Record<string, RequestHandler>;
}

export type UserController = ReturnType<typeof createUserController>;
