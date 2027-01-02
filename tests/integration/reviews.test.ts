import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LlmClient } from '../../src/modules/reviews/llm.client.ts';
import { buildReviewText } from '../support/builders.ts';
import { createTestApi, type Client } from './support/test-api.ts';

/** The longest text that the API accepts, so the database has to accept it too. */
const TEXT = buildReviewText(4_000);
const ask = vi.fn<LlmClient['ask']>();
const api = createTestApi({ llm: { model: 'gemma', ask } });

let clara: Client;
let admin: Client;

/** Writes the same text for every book and finds no spoiler in it. */
const writeReviews = () =>
  ask.mockImplementation(({ rules }) =>
    Promise.resolve(rules.includes('APROVADA') ? 'APROVADA' : TEXT),
  );

beforeEach(async () => {
  await api.reset();
  ask.mockReset();
  writeReviews();
  clara = await api.signUp('Clara Mendes');
  admin = await api.signUpAdmin();
});
afterAll(api.close);

const discussionOf = async (client: Client, readingId: number) =>
  (await client.get(`/api/readings/${readingId}/comments`).expect(200)).body;

/** Puts a book on the shelf and returns the addresses of its discussion and its review. */
async function addBook(title = 'Dom Casmurro') {
  const readingId = await api.startReading(clara, { title });
  const { body } = await clara.get(`/api/readings/${readingId}`).expect(200);
  return { readingId, review: `/api/admin/books/${body.book.id}/review` };
}

const waitForStatus = (review: string, status: string) =>
  vi.waitFor(async () => expect((await admin.get(review)).body.status).toBe(status));

describe('the review of a new book', () => {
  it('reaches the discussion, apart from the comments', async () => {
    const { readingId, review } = await addBook();
    await waitForStatus(review, 'ready');

    expect(await discussionOf(clara, readingId)).toEqual({
      review: { text: TEXT },
      comments: [],
      lockedCount: 0,
    });
  });

  it('is written only once, no matter how many readers have the book', async () => {
    const { review } = await addBook();
    await waitForStatus(review, 'ready');

    const rafael = await api.signUp('Rafael Nogueira');
    const rafaels = await api.startReading(rafael);

    expect((await discussionOf(rafael, rafaels)).review).toEqual({ text: TEXT });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('never reaches the readers when it does not pass the check', async () => {
    ask.mockImplementation(({ rules }) =>
      Promise.resolve(
        rules.includes('APROVADA') ? 'REPROVADA' : 'Ela morre no fim. ' + buildReviewText(),
      ),
    );

    const { readingId, review } = await addBook();
    await waitForStatus(review, 'unavailable');

    expect((await discussionOf(clara, readingId)).review).toBeNull();
    expect((await admin.get(review)).body).toEqual({
      status: 'unavailable',
      text: null,
      llmModel: null,
    });
    expect(ask).toHaveBeenCalledTimes(6);
  });

  it('does not keep the reader waiting', async () => {
    ask.mockImplementation(() => new Promise(() => undefined));
    const stuck = createTestApi({ llm: { model: 'gemma', ask } });
    const reader = await stuck.signUp('Helena Vasconcelos');

    const readingId = await stuck.startReading(reader);

    expect((await discussionOf(reader, readingId)).review).toBeNull();
    await stuck.close();
  });
});

describe('administration', () => {
  it('sees, hides and asks for another review', async () => {
    const { readingId, review } = await addBook();
    await waitForStatus(review, 'ready');
    expect((await admin.get(review).expect(200)).body).toEqual({
      status: 'ready',
      text: TEXT,
      llmModel: 'gemma',
    });

    await admin.delete(review).expect(204);
    expect((await discussionOf(clara, readingId)).review).toBeNull();
    expect((await admin.get(review)).body).toMatchObject({ status: 'hidden', text: TEXT });

    await admin.post(review).expect(204);
    await waitForStatus(review, 'ready');
    expect((await discussionOf(clara, readingId)).review).toEqual({ text: TEXT });
  });

  it('deletes the review together with the book', async () => {
    const { review } = await addBook();
    await waitForStatus(review, 'ready');

    await admin.delete(review.replace('/review', '')).expect(204);

    await admin.get(review).expect(404);
    await admin.post(review).expect(404);
    await admin.delete(review).expect(404);
    expect(await api.prisma.bookReview.count()).toBe(0);
  });
});

describe('the free quota', () => {
  it('is protected from who registers books in bulk', async () => {
    const limited = createTestApi({ bookRateLimit: 1 });
    const reader = await limited.signUp('Rafael Nogueira');
    const book = { title: 'Iracema', author: 'José de Alencar', numberOfPages: 128 };

    await reader.post('/api/books').send(book).expect(201);
    await reader.post('/api/books').send(book).expect(429);
    await reader.post('/api/books/open-library').send({ openLibraryId: 'OL1W' }).expect(429);
    await limited.close();
  });
});
