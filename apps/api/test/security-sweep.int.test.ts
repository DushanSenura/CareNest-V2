/**
 * Checks every route the API publishes, so a new one cannot quietly skip authentication, origin
 * checking or input handling.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ROLES } from '@carenest/permissions';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let routes: { method: Method; path: string }[];

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const METHODS: Method[] = ['get', 'post', 'put', 'patch', 'delete'];
const ID = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

/** Everything reachable without a session. Adding to this list is a security decision. */
const PUBLIC = [
  'get /health/live',
  'get /health/ready',
  // Answers only to the monitoring token, and is absent without one.
  'get /metrics',
  'post /auth/login',
  'post /auth/mfa/verify',
  'post /auth/refresh',
  'post /auth/forgot-password',
  'post /auth/reset-password',
  'post /auth/verify-email',
  'post /device-readings',
  'post /payment-notifications/{provider}',
];
/** Called by other machines, which send no origin. Each authenticates the caller itself. */
const FROM_MACHINES = ['post /device-readings', 'post /payment-notifications/{provider}'];
/** Ends or renews a session and is harmless without one. */
const SESSIONLESS = ['post /auth/logout'];

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  routes = Object.entries(document.paths).flatMap(([full, operations]) => {
    const path = full.replace(/^\/api\/v1/, '');
    return METHODS.filter((method) => method in operations).map((method) => ({ method, path }));
  });
});
afterAll(() => app.close());

const nameOf = ({ method, path }: { method: Method; path: string }) => `${method} ${path}`;
const concrete = (path: string) =>
  path.replace(/\{(\w+)\}/g, (_, name: string) =>
    name === 'key' ? 'care.tasks' : name === 'provider' || name === 'queue' ? 'email' : ID,
  );

describe('monitoring', () => {
  it('is absent without a token and counts without naming anybody', async () => {
    expect((await new Browser(app).get('/metrics')).status).toBe(404);
    const token = 'm'.repeat(40);
    const monitored = await createTestApp(testEnv({ METRICS_TOKEN: token }));
    try {
      const browser = new Browser(monitored);
      expect((await browser.get('/metrics')).status).toBe(401);
      const response = await browser.send('get', '/metrics', undefined, {
        authorization: `Bearer ${token}`,
      });
      expect(response.status).toBe(200);
      expect(response.text).toContain('carenest_dependency_up{dependency="database"} 1');
      expect(response.text).toContain('carenest_http_requests_total{status="4xx"}');
      expect(response.text).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}/);
    } finally {
      await monitored.close();
    }
  });
});

describe('every route', () => {
  it('is known to this sweep', () => {
    expect(routes.length).toBeGreaterThan(400);
    for (const name of PUBLIC) expect(routes.map(nameOf)).toContain(name);
  });

  it('refuses a visitor without a session unless it is deliberately public', async () => {
    const open: string[] = [];
    for (const route of routes) {
      const name = nameOf(route);
      if (PUBLIC.includes(name) || SESSIONLESS.includes(name)) continue;
      const response = await new Browser(app).send(route.method, concrete(route.path));
      if (response.status !== 401) open.push(`${name} -> ${response.status}`);
    }
    expect(open).toEqual([]);
  });

  it('refuses changes that do not come from the web application', async () => {
    const accepted: string[] = [];
    for (const route of routes) {
      if (route.method === 'get' || FROM_MACHINES.includes(nameOf(route))) continue;
      for (const origin of [undefined, 'https://elsewhere.example.test']) {
        const call = request(app.getHttpServer())[route.method](`/api/v1${concrete(route.path)}`);
        const response = await (origin ? call.set('origin', origin) : call);
        if (response.body.error?.code !== 'CSRF_REJECTED') {
          accepted.push(`${nameOf(route)} -> ${response.status}`);
        }
      }
    }
    expect(accepted).toEqual([]);
  });

  it.each(ROLES)('answers %s without failing', async (role) => {
    const tenant = await world.tenant();
    const scope =
      role === 'SUPER_ADMIN'
        ? {}
        : {
            organizationId: tenant.organizationId,
            facilityId: tenant.facilityId,
            branchId: tenant.branchId,
          };
    const { browser } = await world.signedIn(role, scope);
    const failed: string[] = [];
    for (const route of routes) {
      // These would end the session the sweep is using, or probe outside services.
      if (/^\/auth\/|\/integrations\/|\/context/.test(route.path)) continue;
      const response = await browser.send(
        route.method,
        concrete(route.path),
        route.method === 'get' ? undefined : {},
      );
      if (response.status >= 500 && response.body.error?.code !== 'AI_FAILED') {
        failed.push(`${nameOf(route)} -> ${response.status} ${response.body.error?.code}`);
      }
    }
    expect(failed).toEqual([]);
  });
});
