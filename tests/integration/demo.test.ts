import { execFileSync } from 'node:child_process';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from './support/database.ts';
import { createTestApi, type Client } from './support/test-api.ts';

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
});
