import type { Router } from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApiRouter } from '../../src/api-router.ts';
import { openApiDocument } from '../../src/docs/openapi.ts';
import { createTestApi, type Client } from './support/test-api.ts';

type Method = 'get' | 'post' | 'patch' | 'delete';
interface Endpoint {
  method: Method;
  path: string;
  isPublic: boolean;
}

const api = createTestApi();

beforeEach(api.reset);
afterAll(api.close);

const documented: Endpoint[] = Object.entries(openApiDocument.paths).flatMap(([path, item]) =>
  Object.entries(item).flatMap(([method, operation]) =>
    'security' in operation
      ? [{ method: method as Method, path, isPublic: operation.security.length === 0 }]
      : [],
  ),
);

const label = ({ method, path }: Pick<Endpoint, 'method' | 'path'>) =>
  `${method.toUpperCase()} ${path}`;

function listRoutes(router: Router): string[] {
  return router.stack.flatMap(({ route, handle }) => {
    if (!route) return listRoutes(handle as unknown as Router);
    const path = route.path.replace(':id', '{id}');
    return [...new Set(route.stack.map(({ method }) => label({ method: method as Method, path })))];
  });
}

const call = (client: Pick<Client, Method>, { method, path }: Endpoint) =>
  client[method](`/api${path.replace('{id}', '1')}`);

describe('documentation', () => {
  it('describes every route, and only routes that exist', () => {
    const routes = listRoutes(createApiRouter(api.dependencies));

    expect(documented.map(label).sort()).toEqual(routes.sort());
  });

  it('is published as a page and as JSON', async () => {
    const page = await request(api.app).get('/docs/').expect(200);
    expect(page.text).toContain('swagger-ui');

    const { body } = await request(api.app).get('/docs.json').expect(200);
    expect(body.openapi).toBe('3.1.0');
  });
});

describe('access control', () => {
  const privateEndpoints = documented.filter(({ isPublic }) => !isPublic);
  const adminEndpoints = documented.filter(({ path }) => path.startsWith('/admin/'));

  it('requires a session in everything that is not public', async () => {
    for (const endpoint of privateEndpoints) {
      const { status } = await call(request(api.app), endpoint);
      expect(status, label(endpoint)).toBe(401);
    }
  });

  it('keeps readers out of the administration', async () => {
    const reader = await api.signUp('Clara Mendes');

    expect(adminEndpoints.length).toBeGreaterThan(0);
    for (const endpoint of adminEndpoints) {
      const { status, body } = await call(reader, endpoint);
      expect(status, label(endpoint)).toBe(403);
      expect(body.error.code).toBe('ADMIN_ONLY');
    }
  });
});

describe('errors', () => {
  it('answers unknown addresses and malformed requests in the same format', async () => {
    const unknown = await request(api.app).get('/api/nothing-here');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('ROUTE_NOT_FOUND');

    const malformed = await request(api.app)
      .post('/api/auth/login')
      .type('json')
      .send('{"email": ');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_REQUEST');

    const huge = await request(api.app)
      .post('/api/auth/login')
      .send({ email: 'a'.repeat(40_000) });
    expect(huge.status).toBe(413);
  });

  it('does not expose the details of unexpected failures', async () => {
    const broken = createTestApi({
      environment: { DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/unreachable' },
    });

    const { status, text } = await request(broken.app)
      .post('/api/auth/login')
      .send({ email: 'clara@example.com', password: 'qualquer' });
    await broken.close();

    expect(status).toBe(500);
    expect(JSON.parse(text)).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Algo deu errado. Tente novamente em instantes.' },
    });
  });
});

describe('health', () => {
  it('tells when the API is up', async () => {
    await request(api.app).get('/health').expect(200, { status: 'ok' });
  });

  it('tells apart a database that cannot be reached', async () => {
    const broken = createTestApi({
      environment: { DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/unreachable' },
    });

    await request(api.app).get('/health/database').expect(200, { status: 'ok' });
    await request(broken.app).get('/health').expect(200);
    await request(broken.app).get('/health/database').expect(500);
    await broken.close();
  });
});
