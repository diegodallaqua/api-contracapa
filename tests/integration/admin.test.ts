import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApi, emailOf, PASSWORD, type Client } from './support/test-api.ts';

const api = createTestApi();

let admin: Client;
let clara: Client;

beforeEach(async () => {
  await api.reset();
  admin = await api.signUpAdmin();
  clara = await api.signUp('Clara Mendes');
});
afterAll(api.close);

const login = (email: string, password: string) =>
  request(api.app).post('/api/auth/login').send({ email, password });

describe('users', () => {
  it('can be created, found, edited and deleted', async () => {
    const { body: created } = await admin
      .post('/api/admin/users')
      .send({ name: 'Helena', email: 'helena@example.com', password: PASSWORD, type: 'admin' })
      .expect(201);
    expect(created).toMatchObject({ name: 'Helena', type: 'admin' });
    expect(created).not.toHaveProperty('passwordHash');

    const found = await admin.get('/api/admin/users').query({ search: 'HELENA' }).expect(200);
    expect(found.body).toEqual({ items: [created], total: 1, page: 1, pageSize: 20 });

    const { body: edited } = await admin
      .patch(`/api/admin/users/${created.id}`)
      .send({ name: 'Helena Vasconcelos', type: 'reader' })
      .expect(200);
    expect(edited).toEqual({ ...created, name: 'Helena Vasconcelos', type: 'reader' });

    await admin.delete(`/api/admin/users/${created.id}`).expect(204);
    await admin.delete(`/api/admin/users/${created.id}`).expect(404);
  });

  it('lose their open sessions when an administrator changes the password', async () => {
    const { body } = await clara.get('/api/auth/session');

    await admin
      .patch(`/api/admin/users/${body.user.id}`)
      .send({ password: 'uma senha nova' })
      .expect(200);

    await clara.get('/api/readings').expect(401);
    await login(emailOf('Clara Mendes'), PASSWORD).expect(401);
    await login(emailOf('Clara Mendes'), 'uma senha nova').expect(200);
  });

  it('keep the type of the demo account, which anyone can open', async () => {
    const demoType = await api.prisma.userType.findFirstOrThrow({ where: { name: 'demo' } });
    const { id } = await api.prisma.user.update({
      where: { email: emailOf('Clara Mendes') },
      data: { userTypeId: demoType.id },
    });
    const visitor = request.agent(api.app);
    await visitor.post('/api/auth/demo').expect(200);

    for (const type of ['admin', 'reader']) {
      const { status, body } = await admin.patch(`/api/admin/users/${id}`).send({ type });

      expect(status).toBe(409);
      expect(body.error.code).toBe('DEMO_TYPE_LOCKED');
    }
    await visitor.get('/api/admin/users').expect(403);

    const { body: edited } = await admin
      .patch(`/api/admin/users/${id}`)
      .send({ name: 'Clara M.', email: 'clara.m@demo.invalid', password: 'uma senha nova' })
      .expect(200);
    expect(edited).toMatchObject({ name: 'Clara M.', email: 'clara.m@demo.invalid', type: 'demo' });
  });
});

describe('books', () => {
  const book = {
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    coverUrl: 'https://example.com/capa.jpg',
    openLibraryId: 'OL1003040W',
    suggestedNumberOfPages: 256,
  };

  it('can be created, found, edited and deleted', async () => {
    const { body: created } = await admin.post('/api/admin/books').send(book).expect(201);
    expect(created).toEqual({ id: expect.any(Number), ...book });

    const found = await admin.get('/api/admin/books').query({ search: 'casmurro' }).expect(200);
    expect(found.body).toEqual({ items: [created], total: 1, page: 1, pageSize: 20 });

    const { body: edited } = await admin
      .patch(`/api/admin/books/${created.id}`)
      .send({ coverUrl: null })
      .expect(200);
    expect(edited).toEqual({ ...created, coverUrl: null });

    await admin.delete(`/api/admin/books/${created.id}`).expect(204);
    await admin.patch(`/api/admin/books/${created.id}`).send({ title: 'Outro' }).expect(404);
  });

  it('take their readings and comments along when deleted', async () => {
    const readingId = await api.startReading(clara);
    await api.publish(clara, readingId, { page: 1, text: 'Olá' });
    const { body: reading } = await clara.get(`/api/readings/${readingId}`);

    await admin.delete(`/api/admin/books/${reading.book.id}`).expect(204);

    expect((await clara.get('/api/readings')).body).toEqual([]);
    expect(await api.prisma.comment.count()).toBe(0);
  });

  it('only accept covers that are safe to load', async () => {
    for (const coverUrl of ['javascript:alert(1)', 'http://example.com/a.jpg', '//example.com/a']) {
      const { status, body } = await admin.post('/api/admin/books').send({ ...book, coverUrl });

      expect(status).toBe(400);
      expect(body.error.fields).toHaveProperty('coverUrl');
    }
  });

  it('are listed in pages of 20', async () => {
    await api.prisma.book.createMany({
      data: Array.from({ length: 21 }, (_, index) => ({ title: `Livro ${index + 1}` })),
    });

    const { body } = await admin.get('/api/admin/books').query({ page: 2 }).expect(200);

    expect(body).toMatchObject({ items: [{ title: 'Livro 21' }], total: 21, page: 2 });
  });
});

describe('comments', () => {
  it('can be created in a reading, edited and deleted', async () => {
    const readingId = await api.startReading(clara, { numberOfPages: 256 });

    const readings = await admin.get('/api/admin/readings').query({ search: 'clara' }).expect(200);
    expect(readings.body).toEqual([
      { id: readingId, readerName: 'Clara Mendes', bookTitle: 'Dom Casmurro', numberOfPages: 256 },
    ]);

    const { body: created } = await admin
      .post('/api/admin/comments')
      .send({ readingId, page: 1, text: 'Boas-vindas ao livro.' })
      .expect(201);
    expect(created.authorName).toBe('Clara Mendes');

    const { body: edited } = await admin
      .patch(`/api/admin/comments/${created.id}`)
      .send({ page: 129, text: 'Na metade.' })
      .expect(200);
    expect(edited).toMatchObject({ page: 129, position: 0.5, text: 'Na metade.' });

    await admin.delete(`/api/admin/comments/${created.id}`).expect(204);
    expect((await clara.get(`/api/readings/${readingId}/comments`)).body.comments).toEqual([]);
  });

  it('can be reviewed from the reports, which may be dismissed', async () => {
    const rafael = await api.signUp('Rafael Nogueira');
    const claras = await api.startReading(clara, { currentPage: 256 });
    const rafaels = await api.startReading(rafael);
    await api.publish(rafael, rafaels, { page: 1, text: 'Tudo certo aqui.' });
    const id = await api.publish(rafael, rafaels, { page: 2, text: 'Ele conta o final.' });
    await clara.post(`/api/comments/${id}/reports`).expect(204);

    const reported = () => admin.get('/api/admin/comments').query({ reported: true }).expect(200);
    expect((await reported()).body).toMatchObject({
      total: 1,
      items: [
        {
          id,
          text: 'Ele conta o final.',
          reportCount: 1,
          reading: { readerName: 'Rafael Nogueira', bookTitle: 'Dom Casmurro' },
        },
      ],
    });

    await admin.delete(`/api/admin/comments/${id}/reports`).expect(204);

    expect((await reported()).body.total).toBe(0);
    const discussion = await clara.get(`/api/readings/${claras}/comments`);
    expect(discussion.body.comments).toHaveLength(2);
  });
});
