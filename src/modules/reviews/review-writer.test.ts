import type { Logger } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildReviewText } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import type { OpenLibraryClient } from '../books/open-library.client.ts';
import type { DiscussionChannel } from '../comments/discussion-channel.ts';
import type { LlmClient } from './llm.client.ts';
import { createReviewWriter } from './review-writer.ts';
import type { PendingReview, ReviewRepository } from './reviews.repository.ts';

const TEXT = buildReviewText();
const ONE_MINUTE = 60_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const pendingReview = (overrides: Partial<PendingReview> = {}): PendingReview => ({
  bookId: 100,
  attempts: 0,
  book: { title: 'Dom Casmurro', author: 'Machado de Assis', openLibraryId: null },
  ...overrides,
});

/** Runs the writer over a queue in memory. What fails goes back to the end of it. */
function setUp(...pending: PendingReview[]) {
  const ask = vi.fn<LlmClient['ask']>();
  const notify = vi.fn();
  const findSynopsis = vi.fn<OpenLibraryClient['findSynopsis']>().mockResolvedValue(null);
  const updatePending = vi.fn<ReviewRepository['updatePending']>((bookId, { status }) => {
    if (status !== 'pending') {
      const index = pending.findIndex((review) => review.bookId === bookId);
      pending.splice(index, 1);
    }
    return Promise.resolve();
  });
  const takeNextPending = vi.fn(() => {
    const next = pending.shift();
    if (next) pending.push(next);
    return Promise.resolve(next ?? null);
  });

  const writer = createReviewWriter({
    reviewRepository: fake<ReviewRepository>({ takeNextPending, updatePending }),
    openLibrary: fake<OpenLibraryClient>({ findSynopsis }),
    llm: { model: 'gemma', ask },
    discussionChannel: fake<DiscussionChannel>({ notify }),
    logger: fake<Logger>({ info: vi.fn(), warn: vi.fn() }),
  });

  return { writer, ask, notify, findSynopsis, updatePending, pending };
}

/** Lets the writer do everything that does not depend on waiting. */
const settle = () => vi.advanceTimersByTimeAsync(0);

describe('a new book', () => {
  it('gets a review once the LLM has found no spoiler in what it wrote', async () => {
    const { writer, ask, notify, updatePending } = setUp(pendingReview());
    ask.mockResolvedValueOnce(TEXT).mockResolvedValueOnce('APROVADA');

    writer.wake();
    await settle();

    expect(ask.mock.calls[1]?.[0].data).toContain(TEXT);
    expect(updatePending.mock.calls).toEqual([
      [100, { status: 'ready', text: TEXT, llmModel: 'gemma' }],
    ]);
    expect(notify.mock.calls).toEqual([[100]]);
  });

  it('is presented to the LLM with the synopsis of the Open Library', async () => {
    const book = { title: 'Iracema', author: 'José de Alencar', openLibraryId: 'OL1W' };
    const { writer, ask, findSynopsis } = setUp(pendingReview({ book }));
    findSynopsis.mockResolvedValue('Uma lenda do Ceará.');
    ask.mockResolvedValueOnce(TEXT).mockResolvedValueOnce('APROVADA');

    writer.wake();
    await settle();

    expect(findSynopsis).toHaveBeenCalledWith('OL1W');
    for (const [{ data }] of ask.mock.calls) {
      expect(JSON.parse(data)).toMatchObject({ titulo: 'Iracema', sinopse: 'Uma lenda do Ceará.' });
    }
  });

  it('is left without a review when the LLM does not know it', async () => {
    const { writer, ask, notify, updatePending } = setUp(pendingReview());
    ask.mockResolvedValueOnce('DESCONHECIDO');

    writer.wake();
    await settle();

    expect(updatePending.mock.calls).toEqual([[100, { status: 'unavailable' }]]);
    expect(ask).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('a text that cannot be shown', () => {
  it.each([
    ['has a spoiler', [TEXT, 'REPROVADA']],
    ['is longer than the limit', [buildReviewText(4_001)]],
    ['never came', ['']],
  ])('is counted when it %s, and the book stays in the queue', async (_reason, answers) => {
    const { writer, ask, updatePending } = setUp(pendingReview());
    for (const answer of answers) ask.mockResolvedValueOnce(answer);
    ask.mockResolvedValueOnce(TEXT).mockResolvedValueOnce('APROVADA');

    writer.wake();
    await settle();

    expect(updatePending.mock.calls).toMatchObject([
      [100, { status: 'pending', attempts: 1 }],
      [100, { status: 'ready' }],
    ]);
  });

  it('is the last one at the third attempt', async () => {
    const { writer, ask, notify, updatePending } = setUp(pendingReview({ attempts: 2 }));
    ask.mockResolvedValueOnce(TEXT).mockResolvedValueOnce('REPROVADA');

    writer.wake();
    await settle();

    expect(updatePending.mock.calls).toEqual([[100, { status: 'unavailable', attempts: 3 }]]);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('a failure of the LLM', () => {
  it('is not counted, and each new try takes longer, up to one hour', async () => {
    const { writer, ask, updatePending } = setUp(pendingReview());
    ask.mockRejectedValue(new Error('The LLM answered with status 429'));

    writer.wake();
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);

    let calls = 1;
    for (const minutes of [1, 2, 4, 8, 16, 32, 60, 60]) {
      await vi.advanceTimersByTimeAsync(minutes * ONE_MINUTE - 1);
      expect(ask).toHaveBeenCalledTimes(calls);

      await vi.advanceTimersByTimeAsync(1);
      calls += 1;
      expect(ask).toHaveBeenCalledTimes(calls);
    }
    expect(updatePending).not.toHaveBeenCalled();
  });

  it('with one book does not hold the others', async () => {
    const { writer, ask, notify } = setUp(
      pendingReview({ bookId: 1 }),
      pendingReview({ bookId: 2 }),
    );
    ask.mockRejectedValueOnce(new Error('The LLM answered with status 400'));
    ask.mockImplementation(({ rules }) =>
      Promise.resolve(rules.includes('APROVADA') ? 'APROVADA' : TEXT),
    );

    writer.wake();
    await vi.advanceTimersByTimeAsync(ONE_MINUTE);

    expect(notify.mock.calls).toEqual([[2], [1]]);
  });
});

describe('the queue', () => {
  it('goes one book at a time, even when many arrive together', async () => {
    const { writer, ask, pending } = setUp(
      pendingReview({ bookId: 1 }),
      pendingReview({ bookId: 2 }),
    );
    let open = 0;
    let mostOpen = 0;
    ask.mockImplementation(async ({ rules }) => {
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      await new Promise((resolve) => setTimeout(resolve, 10));
      open -= 1;
      return rules.includes('APROVADA') ? 'APROVADA' : TEXT;
    });

    writer.wake();
    writer.wake();
    writer.wake();
    await vi.advanceTimersByTimeAsync(100);

    expect(pending).toEqual([]);
    expect(ask).toHaveBeenCalledTimes(4);
    expect(mostOpen).toBe(1);
  });

  it('is kept when the API stops in the middle of a review', async () => {
    const { writer, ask, updatePending } = setUp(pendingReview());
    ask.mockImplementation(
      (_prompt, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    writer.wake();
    await settle();
    writer.stop();
    await settle();

    expect(updatePending).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is not waited for when the API stops between two tries', async () => {
    const { writer, ask } = setUp(pendingReview());
    ask.mockRejectedValue(new Error('The LLM answered with status 503'));

    writer.wake();
    await settle();
    writer.stop();

    expect(vi.getTimerCount()).toBe(0);
  });
});
