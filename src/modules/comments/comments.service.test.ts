import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildComment, buildReading, buildUser } from '../../../tests/support/builders.ts';
import { fake } from '../../../tests/support/fake.ts';
import type { ReadingRepository } from '../readings/readings.repository.ts';
import type { ReviewRepository } from '../reviews/reviews.repository.ts';
import type { CommentRepository, StoredComment } from './comments.repository.ts';
import { createCommentService } from './comments.service.ts';
import type { DiscussionChannel } from './discussion-channel.ts';

const READER = 1;
const READING = 10;
const reader = buildUser({ id: READER });
const notify = vi.fn();
const findReady = vi.fn<ReviewRepository['findReady']>();

beforeEach(() => {
  notify.mockClear();
  findReady.mockReset().mockResolvedValue(null);
});

function createService(
  comments: Partial<CommentRepository>,
  readings: Partial<ReadingRepository> = {
    findOwned: vi.fn().mockResolvedValue(buildReading({ currentPage: 142, numberOfPages: 256 })),
  },
) {
  return createCommentService({
    commentRepository: fake<CommentRepository>(comments),
    readingRepository: fake<ReadingRepository>(readings),
    reviewRepository: fake<ReviewRepository>({ findReady }),
    discussionChannel: fake<DiscussionChannel>({ notify }),
  });
}

const withComments = (...comments: StoredComment[]) =>
  createService({ listByBook: vi.fn().mockResolvedValue(comments) });

describe('getDiscussion', () => {
  it('returns comments up to the exact page of the reader and only counts the rest', async () => {
    const service = withComments(
      buildComment({ id: 1, page: 34 }),
      buildComment({ id: 2, page: 142 }),
      buildComment({ id: 3, page: 143 }),
      buildComment({ id: 4, page: 226 }),
    );

    const discussion = await service.getDiscussion(reader, READING);

    expect(discussion.comments.map(({ id }) => id)).toEqual([1, 2]);
    expect(discussion.lockedCount).toBe(2);
  });

  it('leaves nothing about locked comments in the result', async () => {
    const service = withComments(
      buildComment({ id: 987, page: 226, authorName: 'Marina Prado', text: 'O final do livro' }),
    );

    const discussion = await service.getDiscussion(reader, READING);

    expect(discussion).toEqual({ review: null, comments: [], lockedCount: 1 });
  });

  it('brings the review of the book, which is not one of the comments', async () => {
    findReady.mockResolvedValue({ text: 'Um clássico sobre ciúme e memória.' });

    const discussion = await withComments().getDiscussion(reader, READING);

    expect(findReady).toHaveBeenCalledWith(100);
    expect(discussion).toEqual({
      review: { text: 'Um clássico sobre ciúme e memória.' },
      comments: [],
      lockedCount: 0,
    });
  });

  it('hides reported comments from the reporter without counting them as locked', async () => {
    const service = withComments(
      buildComment({ id: 1, page: 34, isReportedByViewer: true }),
      buildComment({ id: 2, page: 200, isReportedByViewer: true }),
      buildComment({ id: 3, page: 50 }),
    );

    const discussion = await service.getDiscussion(reader, READING);

    expect(discussion.comments.map(({ id }) => id)).toEqual([3]);
    expect(discussion.lockedCount).toBe(0);
  });

  it('shows and identifies the own comments, even ahead of the current page', async () => {
    const service = withComments(buildComment({ id: 1, page: 250, authorId: READER }));

    const discussion = await service.getDiscussion(reader, READING);

    expect(discussion.comments).toMatchObject([{ id: 1, isOwn: true }]);
    expect(discussion.lockedCount).toBe(0);
  });

  it('asks only for fictional comments in the demo, which anyone can open', async () => {
    const listByBook = vi.fn().mockResolvedValue([]);
    const service = createService({ listByBook });

    await service.getDiscussion(buildUser({ id: READER, type: 'demo' }), READING);
    expect(listByBook).toHaveBeenLastCalledWith(100, READER, { onlyFictional: true });

    await service.getDiscussion(reader, READING);
    expect(listByBook).toHaveBeenLastCalledWith(100, READER, { onlyFictional: false });
  });

  it('refuses a reading that is not on the shelf of the reader', async () => {
    const service = createService({}, { findOwned: vi.fn().mockResolvedValue(null) });

    await expect(service.getDiscussion(reader, READING)).rejects.toMatchObject({
      kind: 'notFound',
      code: 'READING_NOT_FOUND',
    });
  });
});

describe('publish', () => {
  it('calculates the position from the edition saved in the reading', async () => {
    const create = vi.fn().mockResolvedValue(buildComment({ page: 129, authorId: READER }));
    const service = createService({ create });

    await service.publish(READER, READING, { page: 129, text: 'Que virada!' });

    expect(create).toHaveBeenCalledWith(
      READING,
      { page: 129, text: 'Que virada!', position: 0.5 },
      READER,
    );
  });

  it('accepts the last page of the edition and refuses the following one', async () => {
    const create = vi.fn().mockResolvedValue(buildComment({ authorId: READER }));
    const service = createService({ create });

    await service.publish(READER, READING, { page: 256, text: 'Terminei.' });
    await expect(
      service.publish(READER, READING, { page: 257, text: 'Fora do livro.' }),
    ).rejects.toMatchObject({ kind: 'validation', code: 'PAGE_OUT_OF_RANGE' });

    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('own comments', () => {
  it('recalculates the position when the page changes', async () => {
    const update = vi.fn().mockResolvedValue(buildComment({ authorId: READER }));
    const service = createService({
      findById: vi.fn().mockResolvedValue(buildComment({ id: 5, authorId: READER, page: 10 })),
      update,
    });

    await service.updateOwn(READER, 5, { page: 193, text: 'Corrigindo a página.' });

    expect(update).toHaveBeenCalledWith(5, expect.objectContaining({ position: 0.75 }), READER);
  });

  it('cannot be edited or deleted by somebody else', async () => {
    const service = createService({
      findById: vi.fn().mockResolvedValue(buildComment({ authorId: 2 })),
    });
    const forbidden = { kind: 'forbidden', code: 'NOT_THE_AUTHOR' };

    await expect(service.updateOwn(READER, 5, { page: 1, text: 'Oi' })).rejects.toMatchObject(
      forbidden,
    );
    await expect(service.removeOwn(READER, 5)).rejects.toMatchObject(forbidden);
  });

  it('reports a comment that does not exist', async () => {
    const service = createService({ findById: vi.fn().mockResolvedValue(null) });

    await expect(service.removeOwn(READER, 5)).rejects.toMatchObject({ code: 'COMMENT_NOT_FOUND' });
  });
});

describe('moderation', () => {
  it('lets an administrator edit a comment of any reader', async () => {
    const update = vi.fn().mockResolvedValue(buildComment());
    const service = createService({
      findById: vi.fn().mockResolvedValue(buildComment({ id: 5 })),
      update,
    });

    await service.updateAny(99, 5, { page: 129, text: 'Sem spoiler.' });

    expect(update).toHaveBeenCalledWith(5, { page: 129, text: 'Sem spoiler.', position: 0.5 }, 99);
  });

  it('checks the page against the edition of the chosen reading', async () => {
    const service = createService(
      {},
      { findById: vi.fn().mockResolvedValue(buildReading({ numberOfPages: 100 })) },
    );

    await expect(
      service.createForReading(99, { readingId: READING, page: 101, text: 'Oi' }),
    ).rejects.toMatchObject({ code: 'PAGE_OUT_OF_RANGE' });
  });
});

describe('notices to who has the book open', () => {
  const input = { page: 34, text: 'Nova versão.' };
  const service = createService(
    {
      findById: vi.fn().mockResolvedValue(buildComment({ authorId: READER, bookId: 100 })),
      create: vi.fn().mockResolvedValue(buildComment({ bookId: 100 })),
      update: vi.fn().mockResolvedValue(buildComment({ bookId: 100 })),
      remove: vi.fn().mockResolvedValue(undefined),
    },
    {
      findOwned: vi.fn().mockResolvedValue(buildReading()),
      findById: vi.fn().mockResolvedValue(buildReading()),
    },
  );

  it.each([
    ['publishes', () => service.publish(READER, READING, input)],
    ['edits', () => service.updateOwn(READER, 5, input)],
    ['deletes', () => service.removeOwn(READER, 5)],
    [
      'publishes for a reader',
      () => service.createForReading(99, { readingId: READING, ...input }),
    ],
    ['edits as administrator', () => service.updateAny(99, 5, input)],
    ['deletes as administrator', () => service.removeAny(99, 5)],
  ])('are sent once when somebody %s', async (_action, change) => {
    await change();

    expect(notify.mock.calls).toEqual([[100]]);
  });

  it('are not sent when the change is refused', async () => {
    const outside = { page: 257, text: 'Fora do livro.' };

    await expect(service.publish(READER, READING, outside)).rejects.toThrow();
    await expect(service.updateOwn(READER, 5, outside)).rejects.toThrow();
    await expect(service.removeOwn(READER + 1, 5)).rejects.toThrow();

    expect(notify).not.toHaveBeenCalled();
  });
});
