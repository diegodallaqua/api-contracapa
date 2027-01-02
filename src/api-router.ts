import { Router } from 'express';
import type { Env } from './config/env.ts';
import type { PrismaClient } from './generated/prisma/client.ts';
import { createAuthController } from './modules/auth/auth.controller.ts';
import { createAuthRoutes } from './modules/auth/auth.routes.ts';
import { createAuthService } from './modules/auth/auth.service.ts';
import { createGuards } from './modules/auth/guards.ts';
import { createSessionCookieOptions, sessionTtlInSeconds } from './modules/auth/session-cookie.ts';
import { createSessionTokens } from './modules/auth/session-tokens.ts';
import { createBookController } from './modules/books/books.controller.ts';
import { createBookRepository } from './modules/books/books.repository.ts';
import { createBookRoutes } from './modules/books/books.routes.ts';
import { createBookService } from './modules/books/books.service.ts';
import type { CoverStorage } from './modules/books/cover-storage.ts';
import type { OpenLibraryClient } from './modules/books/open-library.client.ts';
import { createCommentController } from './modules/comments/comments.controller.ts';
import { createCommentRepository } from './modules/comments/comments.repository.ts';
import { createCommentRoutes } from './modules/comments/comments.routes.ts';
import { createCommentService } from './modules/comments/comments.service.ts';
import type { DiscussionChannel } from './modules/comments/discussion-channel.ts';
import { createReadingController } from './modules/readings/readings.controller.ts';
import { createReadingRepository } from './modules/readings/readings.repository.ts';
import { createReadingRoutes } from './modules/readings/readings.routes.ts';
import { createReadingService } from './modules/readings/readings.service.ts';
import { createReportController } from './modules/reports/reports.controller.ts';
import { createReportRepository } from './modules/reports/reports.repository.ts';
import { createReportRoutes } from './modules/reports/reports.routes.ts';
import { createReportService } from './modules/reports/reports.service.ts';
import type { ReviewWriter } from './modules/reviews/review-writer.ts';
import { createReviewController } from './modules/reviews/reviews.controller.ts';
import { createReviewRepository } from './modules/reviews/reviews.repository.ts';
import { createReviewRoutes } from './modules/reviews/reviews.routes.ts';
import { createReviewService } from './modules/reviews/reviews.service.ts';
import { createUserController } from './modules/users/users.controller.ts';
import { createUserRepository } from './modules/users/users.repository.ts';
import { createUserRoutes } from './modules/users/users.routes.ts';
import { createUserService } from './modules/users/users.service.ts';
import { createRateLimit } from './shared/http/rate-limit.ts';
import { createPasswordHasher } from './shared/password-hasher.ts';

export interface ApiDependencies {
  env: Env;
  prisma: PrismaClient;
  openLibrary: OpenLibraryClient;
  coverStorage: CoverStorage;
  discussionChannel: DiscussionChannel;
  reviewWriter: ReviewWriter;
  /** Attempts to sign in or sign up allowed per address every 15 minutes. */
  authRateLimit?: number;
  /** Books that readers add to the catalog, per address every 15 minutes. */
  bookRateLimit?: number;
  /** Covers accepted per address every 15 minutes. */
  uploadRateLimit?: number;
}

/** Composition root: the only place that knows how the modules depend on each other. */
export function createApiRouter({
  env,
  prisma,
  openLibrary,
  coverStorage,
  discussionChannel,
  reviewWriter,
  authRateLimit = 30,
  bookRateLimit = 30,
  uploadRateLimit = 30,
}: ApiDependencies): Router {
  const userRepository = createUserRepository(prisma);
  const bookRepository = createBookRepository(prisma);
  const readingRepository = createReadingRepository(prisma);
  const commentRepository = createCommentRepository(prisma);
  const reportRepository = createReportRepository(prisma);
  const reviewRepository = createReviewRepository(prisma);

  const passwordHasher = createPasswordHasher(env.NODE_ENV === 'test' ? 4 : 12);
  const sessionTokens = createSessionTokens({
    secret: env.JWT_SECRET,
    ttlInSeconds: sessionTtlInSeconds(env),
  });

  const userService = createUserService({ userRepository, passwordHasher });
  const authService = createAuthService({
    userRepository,
    readingRepository,
    passwordHasher,
    sessionTokens,
  });
  const bookService = createBookService({
    bookRepository,
    openLibrary,
    coverStorage,
    reviewWriter,
  });
  const readingService = createReadingService({ readingRepository, bookRepository });
  const commentService = createCommentService({
    commentRepository,
    readingRepository,
    reviewRepository,
    discussionChannel,
  });
  const reportService = createReportService({
    reportRepository,
    commentRepository,
    readingRepository,
  });
  const reviewService = createReviewService({ reviewRepository, reviewWriter, discussionChannel });

  const guards = createGuards(authService);
  const authController = createAuthController({
    authService,
    userService,
    cookieOptions: createSessionCookieOptions(env),
    sessionTtlInSeconds: sessionTtlInSeconds(env),
  });

  const router = Router();

  router.use(createAuthRoutes(authController, createRateLimit(authRateLimit)));
  router.use(createUserRoutes(createUserController(userService), guards));
  router.use(
    createBookRoutes(
      createBookController(bookService),
      guards,
      createRateLimit(bookRateLimit),
      createRateLimit(uploadRateLimit),
    ),
  );
  router.use(createReadingRoutes(createReadingController(readingService), guards));
  router.use(
    createCommentRoutes(createCommentController(commentService, discussionChannel), guards),
  );
  router.use(createReportRoutes(createReportController(reportService), guards));
  router.use(createReviewRoutes(createReviewController(reviewService), guards));

  return router;
}
