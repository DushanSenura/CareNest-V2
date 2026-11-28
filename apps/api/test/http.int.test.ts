import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, testEnv } from './support.js';

describe('HTTP foundation', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp(testEnv({ API_DOCS_ENABLED: true }));
  });
  afterAll(() => app.close());

  it('reports liveness in the success envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(response.body).toMatchObject({ success: true, data: { status: 'ok' } });
    expect(response.body.meta.requestId).toBe(response.headers['x-request-id']);
  });

  it('reaches PostgreSQL, Redis and object storage', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(response.body.data).toEqual({
      status: 'ready',
      dependencies: { database: 'up', cache: 'up', storage: 'up' },
    });
  });

  it('keeps a well-formed correlation ID and replaces a malformed one', async () => {
    const server = app.getHttpServer();
    const kept = await request(server).get('/api/v1/health/live').set('x-request-id', 'abc-12345');
    expect(kept.headers['x-request-id']).toBe('abc-12345');
    const replaced = await request(server)
      .get('/api/v1/health/live')
      .set('x-request-id', '<script>');
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns structured errors for unknown routes', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(response.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  it('sends security headers and forbids caching', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows credentials only for configured origins', async () => {
    const server = app.getHttpServer();
    const allowed = await request(server)
      .get('/api/v1/health/live')
      .set('origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const denied = await request(server)
      .get('/api/v1/health/live')
      .set('origin', 'https://attacker.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('documents the health endpoints in OpenAPI', async () => {
    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining(['/api/v1/health/live', '/api/v1/health/ready']),
    );
  });
});

describe('degraded dependencies', () => {
  it('answers 503 and identifies the unreachable service', async () => {
    const app = await createTestApp(testEnv({ S3_ENDPOINT: 'http://127.0.0.1:1' }));
    try {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);
      expect(response.body.error.details.dependencies).toEqual({
        database: 'up',
        cache: 'up',
        storage: 'down',
      });
    } finally {
      await app.close();
    }
  });
});
