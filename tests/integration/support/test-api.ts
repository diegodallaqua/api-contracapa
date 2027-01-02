import { randomBytes } from 'node:crypto';
import request from 'supertest';
import type { ApiDependencies } from '../../../src/api-router.ts';
import { createApp } from '../../../src/app.ts';
import { loadEnv } from '../../../src/config/env.ts';
import { disabledCoverStorage } from '../../../src/modules/books/cover-storage.ts';
import type { OpenLibraryClient } from '../../../src/modules/books/open-library.client.ts';
import { createDiscussionChannel } from '../../../src/modules/comments/discussion-channel.ts';
import type { LlmClient } from '../../../src/modules/reviews/llm.client.ts';
import {
  createReviewWriter,
  disabledReviewWriter,
} from '../../../src/modules/reviews/review-writer.ts';
import { createReviewRepository } from '../../../src/modules/reviews/reviews.repository.ts';
import { createPrismaClient } from '../../../src/shared/database.ts';
import { createLogger } from '../../../src/shared/logger.ts';
import { fake } from '../../support/fake.ts';
import { testDatabaseUrl } from './database.ts';

export const WEB_ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'uma senha longa';

export type Client = ReturnType<typeof request.agent>;

interface Options extends Partial<
  Pick<ApiDependencies, 'authRateLimit' | 'bookRateLimit' | 'uploadRateLimit' | 'coverStorage'>
> {
  environment?: NodeJS.ProcessEnv;
  openLibrary?: Partial<OpenLibraryClient>;
  /** Without one, the books wait in the queue for their reviews. */
  llm?: LlmClient;
}

interface NewReading {
  title?: string;
  numberOfPages?: number;
  currentPage?: number;
}

/** The real application running on the test database. Only the services of others are simulated. */
export function createTestApi({
  environment,
  openLibrary,
  llm,
  coverStorage = disabledCoverStorage,
  authRateLimit = Infinity,
  bookRateLimit = Infinity,
  uploadRateLimit = Infinity,
}: Options = {}) {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: testDatabaseUrl(),
    JWT_SECRET: randomBytes(32).toString('hex'),
    WEB_ORIGINS: WEB_ORIGIN,
    ...environment,
  });
  const logger = createLogger(env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  const services = {
    openLibrary: fake<OpenLibraryClient>(openLibrary),
    discussionChannel: createDiscussionChannel(),
  };
  const reviewWriter = llm
    ? createReviewWriter({
        ...services,
        reviewRepository: createReviewRepository(prisma),
        llm,
        logger,
      })
    : disabledReviewWriter;
  const dependencies: ApiDependencies = {
    ...services,
    env,
    prisma,
    coverStorage,
    reviewWriter,
    authRateLimit,
    bookRateLimit,
    uploadRateLimit,
  };
  const app = createApp({ ...dependencies, logger });

  /** Signs up through the API. The client keeps the cookie and sends the CSRF token by itself. */
  async function signUp(name: string): Promise<Client> {
    const client = request.agent(app);
    const { body } = await client
      .post('/api/auth/register')
      .send({ name, email: emailOf(name), password: PASSWORD })
      .expect(201);

    client.set('X-CSRF-Token', body.csrfToken);
    return client;
  }

  async function signUpAdmin(name = 'Administração'): Promise<Client> {
    const client = await signUp(name);
    const type = await prisma.userType.findFirstOrThrow({ where: { name: 'admin' } });
    await prisma.user.update({
      where: { email: emailOf(name) },
      data: { userTypeId: type.id },
    });
    return client;
  }

  /** Puts a book on the shelf and returns the id of the reading. */
  async function startReading(
    client: Client,
    { title = 'Dom Casmurro', numberOfPages = 256, currentPage = 1 }: NewReading = {},
  ): Promise<number> {
    const book = await client
      .post('/api/books')
      .send({ title, author: 'Machado de Assis', numberOfPages })
      .expect(201);
    const reading = await client
      .post('/api/readings')
      .send({ bookId: book.body.id, numberOfPages })
      .expect(201);
    await client.patch(`/api/readings/${reading.body.id}`).send({ currentPage }).expect(200);

    return reading.body.id;
  }

  async function publish(
    client: Client,
    readingId: number,
    comment: { page: number; text: string },
  ): Promise<number> {
    const { body } = await client
      .post(`/api/readings/${readingId}/comments`)
      .send(comment)
      .expect(201);

    return body.id;
  }

  /** Much faster than TRUNCATE for so few rows. */
  async function reset(): Promise<void> {
    await prisma.$transaction([
      prisma.report.deleteMany(),
      prisma.comment.deleteMany(),
      prisma.reading.deleteMany(),
      prisma.bookReview.deleteMany(),
      prisma.book.deleteMany(),
      prisma.user.deleteMany(),
    ]);
  }

  return {
    app,
    dependencies,
    prisma,
    signUp,
    signUpAdmin,
    startReading,
    publish,
    reset,
    close: () => {
      reviewWriter.stop();
      return prisma.$disconnect();
    },
  };
}

export const emailOf = (name: string): string =>
  `${name.toLowerCase().replaceAll(' ', '.').normalize('NFD').replace(/\p{M}/gu, '')}@example.com`;
