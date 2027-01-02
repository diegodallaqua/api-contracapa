import { describe, expect, it, vi } from 'vitest';
import { createOpenLibraryClient } from './open-library.client.ts';

const createClient = (fetch: typeof globalThis.fetch) =>
  createOpenLibraryClient({ timeoutInMs: 50, userAgent: 'test', fetch });

const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status }));

const unavailable = { kind: 'unavailable', code: 'OPEN_LIBRARY_UNAVAILABLE' };

describe('search', () => {
  it('prefers the title and cover of the edition in Portuguese', async () => {
    const client = createClient(
      answering({
        docs: [
          {
            key: '/works/OL82563W',
            title: "Harry Potter and the Philosopher's Stone",
            author_name: ['J. K. Rowling', 'Lia Wyler'],
            cover_i: 1,
            number_of_pages_median: 302,
            editions: {
              docs: [{ title: 'Harry Potter e a Pedra Filosofal', cover_i: 2, language: ['por'] }],
            },
          },
        ],
      }),
    );

    await expect(client.search('harry potter')).resolves.toEqual([
      {
        openLibraryId: 'OL82563W',
        title: 'Harry Potter e a Pedra Filosofal',
        author: 'J. K. Rowling',
        coverUrl: 'https://covers.openlibrary.org/b/id/2-M.jpg',
        suggestedNumberOfPages: 302,
      },
    ]);
  });

  it('asks only for works with author, number of pages and cover', async () => {
    const fetch = answering({ docs: [] });

    await createClient(fetch).search('"Duna": NOT Messias (');

    const q =
      'duna not messias author_name:[* TO *] number_of_pages_median:[1 TO *] cover_i:[1 TO *]';
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(`?${new URLSearchParams({ q }).toString()}&`),
      expect.anything(),
    );
  });

  it('finds nothing for a text without words', async () => {
    const fetch = answering({ docs: [] });

    await expect(createClient(fetch).search('???')).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts works with only the required data and ignores loose editions', async () => {
    const client = createClient(
      answering({
        docs: [
          { key: '/works/OL1W', title: 'Dom Casmurro' },
          { key: '/works/OL2M', title: 'Dom Casmurro' },
        ],
      }),
    );

    await expect(client.search('dom casmurro')).resolves.toEqual([
      {
        openLibraryId: 'OL1W',
        title: 'Dom Casmurro',
        author: null,
        coverUrl: null,
        suggestedNumberOfPages: null,
      },
    ]);
  });

  it.each([
    ['answers with an error', answering({}, 500)],
    ['answers in an unknown format', answering({ results: [] })],
    ['cannot be reached', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'))],
  ])('is unavailable when the service %s', async (_case, fetch) => {
    await expect(createClient(fetch).search('dom casmurro')).rejects.toMatchObject(unavailable);
  });

  it('gives up after the time limit', async () => {
    const neverAnswers: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('timed out')));
      });

    await expect(createClient(neverAnswers).search('dom casmurro')).rejects.toMatchObject(
      unavailable,
    );
  });
});

describe('findById', () => {
  it('returns null when the work does not exist', async () => {
    await expect(createClient(answering({ docs: [] })).findById('OL404W')).resolves.toBeNull();
  });
});

describe('findSynopsis', () => {
  it.each([
    ['a text', { description: ' Bento conta a própria história. ' }],
    [
      'a text with its type',
      { description: { type: '/type/text', value: 'Bento conta a própria história.' } },
    ],
  ])('reads the description of the work, which comes as %s', async (_format, work) => {
    const fetch = answering(work);

    await expect(createClient(fetch).findSynopsis('OL1003040W')).resolves.toBe(
      'Bento conta a própria história.',
    );
    expect(fetch).toHaveBeenCalledWith(
      'https://openlibrary.org/works/OL1003040W.json',
      expect.anything(),
    );
  });

  it.each([
    ['the work has none', answering({ title: 'O Cortiço' })],
    ['the work does not exist', answering({}, 404)],
    [
      'the service cannot be reached',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
    ],
  ])('returns null when %s', async (_case, fetch) => {
    await expect(createClient(fetch).findSynopsis('OL7058886W')).resolves.toBeNull();
  });
});
