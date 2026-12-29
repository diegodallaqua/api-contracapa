import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApi, emailOf, PASSWORD } from './support/test-api.ts';

const api = createTestApi();

beforeEach(api.reset);
afterAll(api.close);

describe('account deletion', () => {
  it('erases everything that belongs to the reader and nothing else', async () => {
    const clara = await api.signUp('Clara Mendes');
    const rafael = await api.signUp('Rafael Nogueira');
    const claras = await api.startReading(clara, { currentPage: 256 });
    const rafaels = await api.startReading(rafael, { currentPage: 256 });
    const fromClara = await api.publish(clara, claras, { page: 1, text: 'Da Clara.' });
    const fromRafael = await api.publish(rafael, rafaels, { page: 1, text: 'Do Rafael.' });
    await clara.post(`/api/comments/${fromRafael}/reports`).expect(204);
    await rafael.post(`/api/comments/${fromClara}/reports`).expect(204);

    await clara.delete('/api/users/me').expect(204);

    const discussion = await rafael.get(`/api/readings/${rafaels}/comments`).expect(200);
    expect(discussion.body.comments).toMatchObject([{ text: 'Do Rafael.' }]);
    expect(await api.prisma.user.findMany({ select: { name: true } })).toEqual([
      { name: 'Rafael Nogueira' },
    ]);
    expect(await api.prisma.reading.count()).toBe(1);
    expect(await api.prisma.report.count()).toBe(0);
    expect(await api.prisma.book.count()).toBe(1);
  });

  it('ends the session and frees the e-mail', async () => {
    const clara = await api.signUp('Clara Mendes');
    const [cookie] =
      (
        await request(api.app)
          .post('/api/auth/login')
          .send({ email: emailOf('Clara Mendes'), password: PASSWORD })
      ).headers['set-cookie'] ?? [];

    await clara.delete('/api/users/me').expect(204);

    // Not even a copy of the cookie kept by another device is accepted.
    await request(api.app)
      .get('/api/readings')
      .set('Cookie', cookie ?? '')
      .expect(401);
    await api.signUp('Clara Mendes');
  });

  it('is refused to the last administrator', async () => {
    const admin = await api.signUpAdmin();

    const { status, body } = await admin.delete('/api/users/me');

    expect(status).toBe(409);
    expect(body.error.code).toBe('LAST_ADMIN');
  });
});
