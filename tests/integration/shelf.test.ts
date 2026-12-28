import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenLibraryClient } from '../../src/modules/books/open-library.client.ts';
import { AppError } from '../../src/shared/app-error.ts';
import { createTestApi, type Client } from './support/test-api.ts';

const openLibrary = {
  search: vi.fn<OpenLibraryClient['search']>(),
  findById: vi.fn<OpenLibraryClient['findById']>(),
};
const api = createTestApi({ openLibrary });

const WORK = {
  openLibraryId: 'OL1003040W',
  title: 'Dom Casmurro',
  author: 'Machado de Assis',
  coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg',
  suggestedNumberOfPages: 269,
};

let clara: Client;

beforeEach(async () => {
  await api.reset();
  openLibrary.search.mockReset();
  openLibrary.findById.mockReset();
  clara = await api.signUp('Clara Mendes');
});
afterAll(api.close);

describe('catalog', () => {
  const titles = async (search: string) => {
    const { body } = await clara.get('/api/books').query({ search }).expect(200);
    return body.map(({ title }: { title: string }) => title);
  };

  beforeEach(async () => {
    const books = [
      ['Memórias Póstumas de Brás Cubas', 'Machado de Assis'],
      ['O Cortiço', 'Aluísio Azevedo'],
      ['100% Leitura', 'Editora Teste'],
    ];
    for (const [title, author] of books) {
      await clara.post('/api/books').send({ title, author, numberOfPages: 240 }).expect(201);
    }
  });

  it('finds books by title or author, ignoring case and accents', async () => {
    expect(await titles('memorias postumas')).toEqual(['Memórias Póstumas de Brás Cubas']);
    expect(await titles('ALUISIO')).toEqual(['O Cortiço']);
    expect(await titles('cubas machado')).toEqual(['Memórias Póstumas de Brás Cubas']);
    expect(await titles('Capitães da Areia')).toEqual([]);
  });

  it('treats wildcard characters as plain text', async () => {
    expect(await titles('100%')).toEqual(['100% Leitura']);
    expect(await titles('_')).toEqual([]);
  });

  it('suggests the most read books first when there is no search', async () => {
    await api.startReading(await api.signUp('Rafael Nogueira'), { title: 'O Cortiço' });

    // The helper registers the title with another author, which makes it a different book.
    expect((await titles('')).at(0)).toBe('O Cortiço');
    expect(await titles('')).toHaveLength(4);
  });

  it('does not register the same title and author twice', async () => {
    const { body } = await clara
      .post('/api/books')
      .send({ title: 'o cortico', author: 'Aluisio Azevedo', numberOfPages: 100 })
      .expect(201);

    expect(body).toMatchObject({ title: 'O Cortiço', suggestedNumberOfPages: 240 });
  });
});

describe('Open Library', () => {
  it('copies the chosen work into the catalog and then recognizes it', async () => {
    openLibrary.search.mockResolvedValue([WORK]);
    openLibrary.findById.mockResolvedValue(WORK);
    const search = () => clara.get('/api/books/open-library').query({ search: 'dom casmurro' });

    expect((await search()).body).toEqual([{ ...WORK, id: null }]);

    const { body: book } = await clara
      .post('/api/books/open-library')
      .send({ openLibraryId: WORK.openLibraryId })
      .expect(201);
    expect(book).toEqual({ ...WORK, id: expect.any(Number) });
    expect((await search()).body).toEqual([book]);
  });

  it('answers 503 when it is down, so that the manual form can be offered', async () => {
    openLibrary.search.mockRejectedValue(
      new AppError('unavailable', 'OPEN_LIBRARY_UNAVAILABLE', 'Fora do ar.'),
    );

    const { status, body } = await clara.get('/api/books/open-library').query({ search: 'dom' });

    expect(status).toBe(503);
    expect(body.error.code).toBe('OPEN_LIBRARY_UNAVAILABLE');
  });
});

describe('shelf', () => {
  it('starts empty and receives books at page 1', async () => {
    expect((await clara.get('/api/readings')).body).toEqual([]);

    const book = await clara
      .post('/api/books')
      .send({ title: 'Iracema', author: 'José de Alencar', numberOfPages: 128 });
    const { body: reading } = await clara
      .post('/api/readings')
      .send({ bookId: book.body.id, numberOfPages: 140 })
      .expect(201);

    expect(reading).toMatchObject({
      currentPage: 1,
      numberOfPages: 140,
      book: { title: 'Iracema', author: 'José de Alencar', coverUrl: null },
    });
    expect((await clara.get('/api/readings')).body).toEqual([reading]);
  });

  it('refuses the same book twice', async () => {
    const readingId = await api.startReading(clara);
    const { body: reading } = await clara.get(`/api/readings/${readingId}`);

    const { status, body } = await clara
      .post('/api/readings')
      .send({ bookId: reading.book.id, numberOfPages: 300 });

    expect(status).toBe(409);
    expect(body.error.code).toBe('BOOK_ALREADY_ON_SHELF');
  });

  it('saves the progress and brings the latest reading to the top', async () => {
    const first = await api.startReading(clara, { title: 'Dom Casmurro' });
    await api.startReading(clara, { title: 'Quincas Borba' });

    const { body } = await clara
      .patch(`/api/readings/${first}`)
      .send({ currentPage: 142 })
      .expect(200);

    expect(body.currentPage).toBe(142);
    expect((await clara.get('/api/readings')).body).toMatchObject([
      { id: first, currentPage: 142 },
      { book: { title: 'Quincas Borba' } },
    ]);
  });

  it.each([0, -1, 257, 10.5, '12', null])('refuses %j as the current page', async (currentPage) => {
    const readingId = await api.startReading(clara, { numberOfPages: 256, currentPage: 10 });

    const { status, body } = await clara.patch(`/api/readings/${readingId}`).send({ currentPage });

    expect(status).toBe(400);
    expect(body.error.fields).toHaveProperty('currentPage');
    expect((await clara.get(`/api/readings/${readingId}`)).body.currentPage).toBe(10);
  });

  it('is private to its owner', async () => {
    const readingId = await api.startReading(clara);
    const rafael = await api.signUp('Rafael Nogueira');

    await rafael.get(`/api/readings/${readingId}`).expect(404);
    await rafael.patch(`/api/readings/${readingId}`).send({ currentPage: 2 }).expect(404);
    expect((await rafael.get('/api/readings')).body).toEqual([]);
  });
});
