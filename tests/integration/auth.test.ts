import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApi, emailOf, PASSWORD, WEB_ORIGIN } from './support/test-api.ts';

const api = createTestApi();

beforeEach(api.reset);
afterAll(api.close);

const account = { name: 'Clara Mendes', email: 'clara@example.com', password: PASSWORD };

describe('sign-up', () => {
  it('creates a reader and opens the session', async () => {
    const client = request.agent(api.app);

    const response = await client
      .post('/api/auth/register')
      .send({ ...account, name: ' Clara Mendes ', email: 'Clara@Example.com', type: 'admin' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: {
        id: expect.any(Number),
        name: 'Clara Mendes',
        email: 'clara@example.com',
        type: 'reader',
        createdAt: expect.any(String),
      },
      csrfToken: expect.any(String),
    });

    const session = await client.get('/api/auth/session').expect(200);
    expect(session.body).toEqual(response.body);
  });

  it('points at every invalid field', async () => {
    const { status, body } = await request(api.app)
      .post('/api/auth/register')
      .send({ name: '  ', email: 'clara', password: 'curta' });

    expect(status).toBe(400);
    expect(body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Confira os dados informados.',
      fields: {
        name: 'Informe seu nome para aparecer nos comentários.',
        email: 'Informe um e-mail válido.',
        password: 'A senha precisa ter pelo menos 8 caracteres.',
      },
    });
  });

  it('refuses an e-mail that is already registered', async () => {
    await api.signUp('Clara Mendes');

    const { status, body } = await request(api.app)
      .post('/api/auth/register')
      .send({ ...account, email: emailOf('Clara Mendes').toUpperCase() });

    expect(status).toBe(409);
    expect(body.error).toMatchObject({
      code: 'EMAIL_IN_USE',
      fields: { email: expect.any(String) },
    });
  });
});

describe('login and logout', () => {
  it('opens a session with the right password only', async () => {
    await api.signUp('Clara Mendes');
    const email = emailOf('Clara Mendes');

    const wrong = await request(api.app)
      .post('/api/auth/login')
      .send({ email, password: 'outra senha longa' });
    expect(wrong.status).toBe(401);
    expect(wrong.headers['set-cookie']).toBeUndefined();

    const right = await request(api.app)
      .post('/api/auth/login')
      .send({ email, password: PASSWORD });
    expect(right.status).toBe(200);
    expect(right.body.user).toMatchObject({ email });
  });

  it('forgets the session on logout', async () => {
    const client = await api.signUp('Clara Mendes');

    await client.post('/api/auth/logout').expect(204);

    const { body } = await client.get('/api/auth/session').expect(200);
    expect(body).toEqual({ user: null, csrfToken: null });
    await client.get('/api/readings').expect(401);
  });
});

describe('session cookie', () => {
  it('is out of reach for scripts and for requests started by other sites', async () => {
    const response = await request(api.app).post('/api/auth/register').send(account);

    expect(response.headers['set-cookie']?.[0]).toMatch(/; HttpOnly; SameSite=Lax$/);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('only travels through HTTPS in production', async () => {
    const production = createTestApi({ environment: { NODE_ENV: 'production' } });

    const response = await request(production.app).post('/api/auth/register').send(account);
    await production.close();

    expect(response.headers['set-cookie']?.[0]).toContain('; Secure;');
  });
});

describe('protection against forged requests', () => {
  it('requires the CSRF token of the session in every write', async () => {
    const client = await api.signUp('Clara Mendes');
    const another = await request(api.app)
      .post('/api/auth/login')
      .send({
        email: emailOf('Clara Mendes'),
        password: PASSWORD,
      });

    for (const token of ['', 'invented', another.body.csrfToken]) {
      const { status, body } = await client
        .post('/api/books')
        .set('X-CSRF-Token', token)
        .send({ title: 'Iracema', author: 'José de Alencar', numberOfPages: 128 });

      expect(status).toBe(403);
      expect(body.error.code).toBe('INVALID_CSRF_TOKEN');
    }
  });

  it('refuses writes from unknown origins, even before there is a session', async () => {
    const register = () => request(api.app).post('/api/auth/register').send(account);

    const forged = await register().set('Origin', 'https://attacker.example');
    expect(forged.status).toBe(403);
    expect(forged.body.error.code).toBe('ORIGIN_NOT_ALLOWED');

    await register().set('Origin', WEB_ORIGIN).expect(201);
  });

  it('shares responses only with the front end', async () => {
    const readSession = (origin: string) =>
      request(api.app).get('/api/auth/session').set('Origin', origin);

    const allowed = await readSession(WEB_ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const unknown = await readSession('https://attacker.example');
    expect(unknown.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('rate limit', () => {
  it('blocks repeated attempts from the same address', async () => {
    const limited = createTestApi({ authRateLimit: 2 });
    const attempt = () =>
      request(limited.app)
        .post('/api/auth/login')
        .send({ email: account.email, password: 'errada' });

    await attempt().expect(401);
    await attempt().expect(401);
    const { status, body } = await attempt();
    await limited.close();

    expect(status).toBe(429);
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});
