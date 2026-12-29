import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFakeBucket } from '../support/fake-bucket.ts';
import { createTestApi, type Client } from './support/test-api.ts';

const { files, storage } = createFakeBucket();
const api = createTestApi({ coverStorage: storage });

const BOOK = { title: 'Iracema', author: 'José de Alencar', numberOfPages: 128 };

let photo: Buffer;
let clara: Client;
let admin: Client;

beforeAll(async () => {
  photo = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#2f5d46' } })
    .jpeg()
    .toBuffer();
});
beforeEach(async () => {
  await api.reset();
  files.clear();
  clara = await api.signUp('Clara Mendes');
  admin = await api.signUpAdmin();
});
afterAll(api.close);

const upload = (reader: Client, body: Buffer | string = photo, type = 'image/jpeg') =>
  reader.post('/api/books/covers').set('Content-Type', type).send(body);

async function uploadCover(reader: Client): Promise<string> {
  const { body } = await upload(reader).expect(201);
  return body.coverUrl;
}

describe('sending a cover', () => {
  it('stores a small image that a new book can use', async () => {
    const coverUrl = await uploadCover(clara);

    const metadata = await sharp(files.get(coverUrl)?.content).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 400 });

    const { body: book } = await clara
      .post('/api/books')
      .send({ ...BOOK, coverUrl })
      .expect(201);
    expect(book.coverUrl).toBe(coverUrl);
  });

  it('refuses files that are not images, whatever their declared type', async () => {
    for (const [content, type] of [
      ['<script>alert(1)</script>', 'image/png'],
      ['texto', 'text/plain'],
      ['{}', 'application/json'],
    ]) {
      const { status, body } = await upload(clara, content, type);

      expect(status).toBe(400);
      expect(body.error.fields).toHaveProperty('cover');
    }
    expect(files.size).toBe(0);
  });

  it('refuses files above 10 MB', async () => {
    const { status, body } = await upload(clara, Buffer.alloc(10 * 1024 * 1024 + 1));

    expect(status).toBe(413);
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('requires an account', async () => {
    await request(api.app)
      .post('/api/books/covers')
      .set('Content-Type', 'image/jpeg')
      .send(photo)
      .expect(401);
  });

  it('is limited by address', async () => {
    const limited = createTestApi({ uploadRateLimit: 0 });
    const reader = await limited.signUp('Rafael Nogueira');

    await upload(reader).expect(429);
    await limited.close();
  });

  it('explains when the bucket is not set up yet', async () => {
    const withoutBucket = createTestApi();
    const reader = await withoutBucket.signUp('Rafael Nogueira');

    const { status, body } = await upload(reader);
    expect(status).toBe(503);
    expect(body.error.code).toBe('COVER_STORAGE_DISABLED');
    await withoutBucket.close();
  });
});

describe('the file of a cover', () => {
  it('is deleted when an administrator replaces it or deletes the book', async () => {
    const first = await uploadCover(clara);
    const { body: book } = await clara.post('/api/books').send({ ...BOOK, coverUrl: first });

    const second = await uploadCover(admin);
    await admin.patch(`/api/admin/books/${book.id}`).send({ coverUrl: second }).expect(200);
    expect([...files.keys()]).toEqual([second]);

    await admin.delete(`/api/admin/books/${book.id}`).expect(204);
    expect(files.size).toBe(0);
  });

  it('survives while another book shows it', async () => {
    const coverUrl = await uploadCover(clara);
    const { body: book } = await clara.post('/api/books').send({ ...BOOK, coverUrl });
    await clara
      .post('/api/books')
      .send({ ...BOOK, title: 'Senhora', coverUrl })
      .expect(201);

    await admin.delete(`/api/admin/books/${book.id}`).expect(204);

    expect([...files.keys()]).toEqual([coverUrl]);
  });
});
