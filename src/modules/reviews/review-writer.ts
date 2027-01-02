import type { Logger } from 'pino';
import type { OpenLibraryClient } from '../books/open-library.client.ts';
import type { DiscussionChannel } from '../comments/discussion-channel.ts';
import type { LlmClient } from './llm.client.ts';
import {
  checkingPrompt,
  isApproval,
  isUnknownBook,
  readReview,
  writingPrompt,
} from './review-prompt.ts';
import type { PendingReview, ReviewChanges, ReviewRepository } from './reviews.repository.ts';

const MAX_ATTEMPTS = 3;
const FIRST_PAUSE_IN_MS = 60_000;
const LONGEST_PAUSE_IN_MS = 60 * 60_000;

interface Dependencies {
  reviewRepository: ReviewRepository;
  openLibrary: OpenLibraryClient;
  llm: LlmClient;
  discussionChannel: DiscussionChannel;
  logger: Logger;
}

/**
 * Writes the reviews one by one, apart from the requests, so that nobody waits for the LLM. The
 * queue is in the database: what is left when the API stops goes on when it starts again.
 */
export function createReviewWriter({
  reviewRepository,
  openLibrary,
  llm,
  discussionChannel,
  logger,
}: Dependencies) {
  const shutdown = new AbortController();
  let work = Promise.resolve();
  let failures = 0;
  let nextTry: NodeJS.Timeout | undefined;

  /** The LLM answers twice: it writes the text and then looks for spoilers in it. */
  async function write({ book, attempts }: PendingReview): Promise<ReviewChanges> {
    const { title, author, openLibraryId } = book;
    const synopsis = openLibraryId && (await openLibrary.findSynopsis(openLibraryId));
    const facts = { title, author, synopsis };

    const answer = await llm.ask(writingPrompt(facts), shutdown.signal);
    if (isUnknownBook(answer)) return { status: 'unavailable' };

    const text = readReview(answer);
    if (text && isApproval(await llm.ask(checkingPrompt(facts, text), shutdown.signal))) {
      return { status: 'ready', text, llmModel: llm.model };
    }

    const refused = attempts + 1;
    return { status: refused < MAX_ATTEMPTS ? 'pending' : 'unavailable', attempts: refused };
  }

  async function writeAll(): Promise<void> {
    clearTimeout(nextTry);

    while (!shutdown.signal.aborted) {
      const review = await reviewRepository.takeNextPending();
      if (!review) return;

      const { bookId } = review;
      const changes = await write(review);
      await reviewRepository.updatePending(bookId, changes);
      failures = 0;

      logger.info({ bookId, status: changes.status }, 'The LLM has answered about a book');
      if (changes.status === 'ready') discussionChannel.notify(bookId);
    }
  }

  /** The service may be down, or the free quota of the day over, so each pause is longer. */
  function pause(error: unknown): void {
    if (shutdown.signal.aborted) return;

    const pauseInMs = Math.min(FIRST_PAUSE_IN_MS * 2 ** failures, LONGEST_PAUSE_IN_MS);
    failures += 1;
    logger.warn({ err: error, pauseInMs }, 'Could not write a review');
    nextTry = setTimeout(wake, pauseInMs);
  }

  /** Goes through the queue once what is already being written is done. */
  function wake(): void {
    work = work.then(writeAll).catch(pause);
  }

  return {
    wake,

    /** What is being written stays in the queue. */
    stop(): void {
      clearTimeout(nextTry);
      shutdown.abort();
    },
  };
}

export type ReviewWriter = ReturnType<typeof createReviewWriter>;

/** Used while the LLM is not set up: the books wait in the queue, and nobody sees a review. */
export const disabledReviewWriter: ReviewWriter = {
  wake: () => undefined,
  stop: () => undefined,
};
