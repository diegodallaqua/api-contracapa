import { execFileSync } from 'node:child_process';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from './support/database.ts';
import { createTestApi, PASSWORD, type Client } from './support/test-api.ts';

const api = createTestApi();

const seed = () =>
  execFileSync(process.execPath, ['prisma/seed.ts'], {
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl(),
      ADMIN_NAME: 'Administração',
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: 'uma senha longa',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });

async function openDemo(): Promise<Client> {
  const client = request.agent(api.app);
  const { body } = await client.post('/api/auth/demo').expect(200);

  client.set('X-CSRF-Token', body.csrfToken);
  return client;
}

beforeAll(async () => {
  await api.reset();
  seed();
});
afterAll(api.close);

describe('seed', () => {
  it('can run again without duplicating or changing anything', async () => {
    const count = () =>
      Promise.all([
        api.prisma.user.count(),
        api.prisma.reading.count(),
        api.prisma.comment.count(),
        api.prisma.bookReview.count(),
      ]);

    const before = await count();
    seed();

    expect(await count()).toEqual(before);
  });

  it('creates the administrator defined in the environment', async () => {
    const { body } = await request(api.app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'uma senha longa' })
      .expect(200);

    expect(body.user.type).toBe('admin');
  });
});

describe('demo shelf', () => {
  it('opens with three books and part of the discussion locked', async () => {
    const client = await openDemo();

    const shelf = await client.get('/api/readings').expect(200);
    expect(
      shelf.body.map(({ book, currentPage }: { book: { title: string }; currentPage: number }) => [
        book.title,
        currentPage,
      ]),
    ).toEqual([
      ['Dom Casmurro', 142],
      ['Memórias Póstumas de Brás Cubas', 64],
      ['O Cortiço', 198],
    ]);

    const discussion = await client.get(`/api/readings/${shelf.body[0].id}/comments`).expect(200);
    expect(discussion.body.comments).toHaveLength(3);
    expect(discussion.body.lockedCount).toBe(2);
  });

  it('lets visitors update the progress, which goes back at the next visit', async () => {
    const visitor = await openDemo();
    const { body: shelf } = await visitor.get('/api/readings');
    const reading = `/api/readings/${shelf[0].id}`;

    await visitor.patch(reading).send({ currentPage: 256 }).expect(200);
    const unlocked = await visitor.get(`${reading}/comments`);
    expect(unlocked.body.lockedCount).toBe(0);

    const nextVisitor = await openDemo();
    const restored = await nextVisitor.get(reading).expect(200);
    expect(restored.body.currentPage).toBe(142);
  });

  it('refuses any other change, because everyone shares the account', async () => {
    const client = await openDemo();
    const { body: shelf } = await client.get('/api/readings');

    const attempts = [
      client.post(`/api/readings/${shelf[0].id}/comments`).send({ page: 1, text: 'Oi' }),
      client.post('/api/books').send({ title: 'Iracema', author: 'Alencar', numberOfPages: 128 }),
      client.post('/api/readings').send({ bookId: 1, numberOfPages: 100 }),
      client.delete('/api/users/me'),
    ];

    for (const { status, body } of await Promise.all(attempts)) {
      expect(status).toBe(403);
      expect(body.error.code).toBe('DEMO_ACCOUNT');
    }
  });

  it('never shows or counts what real readers wrote, not even on the last page', async () => {
    const visitor = await openDemo();
    const { body: shelf } = await visitor.get('/api/readings');
    const readDiscussions = () =>
      Promise.all(
        shelf.map(async ({ id }: { id: number }) => {
          const { body } = await visitor.get(`/api/readings/${id}/comments`).expect(200);
          return body;
        }),
      );
    const original = await readDiscussions();

    const reader = await api.signUp('Leitora Real');
    for (const { book, numberOfPages } of shelf) {
      const { body: reading } = await reader
        .post('/api/readings')
        .send({ bookId: book.id, numberOfPages })
        .expect(201);
      await api.publish(reader, reading.id, { page: 1, text: 'Comecei hoje.' });
      await api.publish(reader, reading.id, { page: numberOfPages, text: 'Terminei.' });
    }
    expect(await readDiscussions()).toEqual(original);

    for (const { id, numberOfPages } of shelf) {
      await visitor.patch(`/api/readings/${id}`).send({ currentPage: numberOfPages }).expect(200);
    }
    const finished = await readDiscussions();
    expect(finished.flatMap(({ comments }) => comments)).toHaveLength(5);
  });

  it('leaves nobody out for readers with an account', async () => {
    const author = await api.signUp('Autora Real');
    await api.publish(author, await api.startReading(author), { page: 1, text: 'Comecei hoje.' });

    const reader = await api.signUp('Outro Leitor');
    const reading = await api.startReading(reader, { currentPage: 256 });
    const { text } = await reader.get(`/api/readings/${reading}/comments`).expect(200);

    expect(text).toContain('Autora Real');
    expect(text).toContain('Rafael Nogueira');
  });

  it('refuses sign-ups that would pass for a fictional reader', async () => {
    const { status, body } = await request(api.app)
      .post('/api/auth/register')
      .send({ name: 'Rafael Nogueira', email: 'Outro.Rafael@Demo.Invalid', password: PASSWORD });

    expect(status).toBe(400);
    expect(body.error.fields).toEqual({ email: 'Informe um e-mail válido.' });
  });
});
