import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApi, emailOf, PASSWORD, type Client } from './support/test-api.ts';

const api = createTestApi();

let clara: Client;
let rafael: Client;

beforeEach(async () => {
  await api.reset();
  clara = await api.signUp('Clara Mendes');
  rafael = await api.signUp('Rafael Nogueira');
});
afterAll(api.close);

const discussionOf = (client: Client, readingId: number) =>
  client.get(`/api/readings/${readingId}/comments`).expect(200);

describe('spoiler protection', () => {
  it('sends nothing about locked comments besides how many there are', async () => {
    const claras = await api.startReading(clara, { currentPage: 142 });
    const rafaels = await api.startReading(rafael, { currentPage: 256 });
    await api.publish(rafael, rafaels, { page: 142, text: 'Na página exata.' });
    await api.publish(rafael, rafaels, { page: 143, text: 'Segredo da página seguinte.' });

    const response = await discussionOf(clara, claras);

    expect(response.body.comments).toMatchObject([
      { page: 142, text: 'Na página exata.', authorName: 'Rafael Nogueira', isOwn: false },
    ]);
    expect(response.body.lockedCount).toBe(1);
    expect(response.text).not.toContain('Segredo');
    expect(response.text).not.toContain('143');
  });

  it('unlocks comments as the reader advances and locks them again when going back', async () => {
    const claras = await api.startReading(clara, { currentPage: 50 });
    const rafaels = await api.startReading(rafael);
    await api.publish(rafael, rafaels, { page: 60, text: 'Mais adiante.' });

    const lockedCountAt = async (currentPage: number) => {
      await clara.patch(`/api/readings/${claras}`).send({ currentPage }).expect(200);
      return (await discussionOf(clara, claras)).body.lockedCount;
    };

    expect(await lockedCountAt(59)).toBe(1);
    expect(await lockedCountAt(60)).toBe(0);
    expect(await lockedCountAt(59)).toBe(1);
  });

  it('compares different editions by position', async () => {
    const claras = await api.startReading(clara, { numberOfPages: 200, currentPage: 101 });
    const rafaels = await api.startReading(rafael, { numberOfPages: 400 });
    await api.publish(rafael, rafaels, { page: 201, text: 'Exatamente na metade.' });
    await api.publish(rafael, rafaels, { page: 202, text: 'Logo depois da metade.' });

    const { body } = await discussionOf(clara, claras);

    expect(body.comments).toMatchObject([{ page: 201, position: 0.5 }]);
    expect(body.lockedCount).toBe(1);
  });

  it('follows the saved progress, no matter what the request says', async () => {
    const claras = await api.startReading(clara, { currentPage: 1 });
    const rafaels = await api.startReading(rafael);
    await api.publish(rafael, rafaels, { page: 200, text: 'Ainda não.' });

    const { body } = await clara
      .get(`/api/readings/${claras}/comments`)
      .query({ currentPage: 256, position: 1 })
      .expect(200);

    expect(body).toEqual({ review: null, comments: [], lockedCount: 1 });
  });

  it('only opens the discussion of books on the own shelf', async () => {
    const rafaels = await api.startReading(rafael);

    await clara.get(`/api/readings/${rafaels}/comments`).expect(404);
    await clara
      .post(`/api/readings/${rafaels}/comments`)
      .send({ page: 1, text: 'Posso entrar?' })
      .expect(404);
  });
});

describe('own comments', () => {
  it('stay visible to the author even ahead of the current page', async () => {
    const claras = await api.startReading(clara, { currentPage: 10 });
    await api.publish(clara, claras, { page: 200, text: 'Anotei antes da hora.' });

    const { body } = await discussionOf(clara, claras);

    expect(body).toMatchObject({ comments: [{ page: 200, isOwn: true }], lockedCount: 0 });
  });

  it('can be edited and deleted only by the author', async () => {
    const claras = await api.startReading(clara);
    const rafaels = await api.startReading(rafael, { currentPage: 256 });
    const comment = `/api/comments/${await api.publish(clara, claras, { page: 1, text: 'Olá' })}`;

    await rafael.patch(comment).send({ page: 1, text: 'Troquei' }).expect(403);
    await rafael.delete(comment).expect(403);

    const { body } = await clara.patch(comment).send({ page: 129, text: 'Olá!' }).expect(200);
    expect(body).toMatchObject({ page: 129, position: 0.5, text: 'Olá!' });

    await clara.delete(comment).expect(204);
    expect((await discussionOf(rafael, rafaels)).body.comments).toEqual([]);
  });

  it('need a text and a page of the edition', async () => {
    const claras = await api.startReading(clara, { numberOfPages: 256 });
    const publish = (comment: object) =>
      clara.post(`/api/readings/${claras}/comments`).send(comment).expect(400);

    expect((await publish({ page: 257, text: 'Oi' })).body.error.fields).toHaveProperty('page');
    expect((await publish({ page: 10, text: '   ' })).body.error.fields).toHaveProperty('text');
  });

  it('keep the text exactly as it was written', async () => {
    const claras = await api.startReading(clara);
    const text = '<script>alert(1)</script>\n"Olhos de ressaca" 📚 - não?';
    await api.publish(clara, claras, { page: 1, text });

    expect((await discussionOf(clara, claras)).body.comments[0].text).toBe(text);
  });
});

describe('reports', () => {
  it('hide the comment only from who reported it', async () => {
    const claras = await api.startReading(clara, { currentPage: 142 });
    const rafaels = await api.startReading(rafael, { currentPage: 142 });
    const id = await api.publish(rafael, rafaels, { page: 100, text: 'Contei demais.' });

    await clara.post(`/api/comments/${id}/reports`).expect(204);

    expect((await discussionOf(clara, claras)).body).toEqual({
      review: null,
      comments: [],
      lockedCount: 0,
    });
    expect((await discussionOf(rafael, rafaels)).body.comments).toHaveLength(1);

    const repeated = await clara.post(`/api/comments/${id}/reports`).expect(409);
    expect(repeated.body.error.code).toBe('ALREADY_REPORTED');
  });

  it('do not reveal whether a locked comment exists', async () => {
    await api.startReading(clara, { currentPage: 1 });
    const rafaels = await api.startReading(rafael);
    const locked = await api.publish(rafael, rafaels, { page: 200, text: 'Segredo.' });

    const onLocked = await clara.post(`/api/comments/${locked}/reports`);
    const onMissing = await clara.post('/api/comments/999999/reports');

    expect(onLocked.status).toBe(404);
    expect(onLocked.body).toEqual(onMissing.body);
  });
});

describe('real time', () => {
  const { discussionChannel } = api.dependencies;
  let server: Server;

  beforeEach(() => {
    server = api.app.listen(0);
  });
  afterEach(() => {
    discussionChannel.close();
    server.close();
  });

  /** Follows a discussion, as an open page does, and keeps what the API says about it. */
  async function follow(name: string, readingId: number): Promise<string[]> {
    const { port } = server.address() as AddressInfo;
    const login = await request(api.app)
      .post('/api/auth/login')
      .send({ email: emailOf(name), password: PASSWORD })
      .expect(200);

    const received: string[] = [];
    http.get(
      `http://localhost:${port}/api/readings/${readingId}/comments/events`,
      { headers: { cookie: login.get('Set-Cookie') } },
      (response) => {
        response.on('data', (chunk) => received.push(String(chunk)));
        response.on('end', () => received.push('end'));
      },
    );

    await vi.waitFor(() => expect(received).toEqual(['data: alive\n\n']));
    received.length = 0;
    return received;
  }

  it('tells that something has changed without revealing what', async () => {
    const claras = await api.startReading(clara, { currentPage: 142 });
    const rafaels = await api.startReading(rafael);
    const received = await follow('Clara Mendes', claras);

    await api.publish(rafael, rafaels, { page: 200, text: 'Segredo do final.' });

    await vi.waitFor(() => expect(received).toEqual(['data: changed\n\n']));
    expect((await discussionOf(clara, claras)).body).toEqual({
      review: null,
      comments: [],
      lockedCount: 1,
    });
  });

  it('covers every change, including the ones of the administration', async () => {
    const admin = await api.signUpAdmin();
    const claras = await api.startReading(clara);
    const rafaels = await api.startReading(rafael);
    const received = await follow('Clara Mendes', claras);

    const first = await api.publish(rafael, rafaels, { page: 1, text: 'Olá' });
    await rafael.patch(`/api/comments/${first}`).send({ page: 2, text: 'Oi' }).expect(200);
    await rafael.delete(`/api/comments/${first}`).expect(204);
    const second = await api.publish(rafael, rafaels, { page: 1, text: 'Contei demais' });
    await admin.delete(`/api/admin/comments/${second}`).expect(204);

    await vi.waitFor(() => expect(received.join('')).toBe('data: changed\n\n'.repeat(5)));
  });

  it('says nothing about other books', async () => {
    const claras = await api.startReading(clara, { title: 'Dom Casmurro' });
    const rafaels = await api.startReading(rafael, { title: 'Quincas Borba' });
    const received = await follow('Clara Mendes', claras);

    await api.publish(rafael, rafaels, { page: 1, text: 'Ao vencedor, as batatas.' });
    await api.publish(clara, claras, { page: 1, text: 'O que Clara escreveu.' });

    await vi.waitFor(() => expect(received.join('')).toBe('data: changed\n\n'));
  });

  it('is only for books on the own shelf', async () => {
    const rafaels = await api.startReading(rafael);

    await clara.get(`/api/readings/${rafaels}/comments/events`).expect(404);
  });

  it('lets the API shut down', async () => {
    const received = await follow('Clara Mendes', await api.startReading(clara));

    discussionChannel.close();
    await new Promise((resolve) => server.close(resolve));

    await vi.waitFor(() => expect(received).toEqual(['end']));
  });
});
