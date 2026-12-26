import type { NestExpressApplication } from '@nestjs/platform-express';
import { ROLE_DETAILS, ROLE_PERMISSIONS, ROLES, type Role } from '@carenest/permissions';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { developmentLoginEnabled, parseEnv } from '../src/config/env.js';
import { demoEmail, DEMO_ORGANIZATION } from '../src/modules/auth/development-accounts.js';
import { Browser, createTestApp, testEnv, World } from './support.js';

const URL = '/auth/development-login';
const on = () =>
  testEnv({ NODE_ENV: 'development', DEV_LOGIN_ENABLED: true, AUTH_RATE_LIMIT: 1000 });

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(on());
  world = new World(app);
  await seed();
});
afterAll(() => app.close());

/** The accounts the development seed makes, in the test database. */
async function seed() {
  const { prisma } = world;
  const organization = await prisma.organization.upsert({
    where: { slug: DEMO_ORGANIZATION },
    create: { slug: DEMO_ORGANIZATION, name: 'Demo Care Group (fictional)' },
    update: {},
  });
  const facility = await prisma.facility.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'LAKESIDE' } },
    create: {
      organizationId: organization.id,
      code: 'LAKESIDE',
      name: 'Lakeside (fictional)',
      timezone: 'Asia/Colombo',
      capacity: 40,
    },
    update: {},
  });
  const branch = await prisma.branch.upsert({
    where: { facilityId_code: { facilityId: facility.id, code: 'MAIN' } },
    create: {
      organizationId: organization.id,
      facilityId: facility.id,
      code: 'MAIN',
      name: 'Main Wing',
    },
    update: {},
  });
  for (const role of ROLES) {
    const { level } = ROLE_DETAILS[role];
    const assignment = {
      isPrimary: true,
      roleKey: role,
      organizationId: level === 'platform' ? null : organization.id,
      facilityId: level === 'facility' || level === 'branch' ? facility.id : null,
      branchId: level === 'branch' ? branch.id : null,
    };
    const account = { firstName: 'Demo', lastName: role, status: 'ACTIVE' as const };
    await prisma.user.upsert({
      where: { email: demoEmail(role) },
      create: {
        ...account,
        email: demoEmail(role),
        passwordHash: 'unusable',
        assignments: { create: assignment },
      },
      update: {
        ...account,
        mfaEnabledAt: null,
        assignments: { deleteMany: {}, create: assignment },
      },
    });
  }
}

describe('development login', () => {
  it('lists every registered role by its readable name', async () => {
    const response = await new Browser(app).get(URL);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(
      ROLES.map((role) => ({ role, label: ROLE_DETAILS[role].label })),
    );
  });

  it.each([...ROLES])('opens a real session with the permissions of %s', async (role: Role) => {
    const client = new Browser(app);
    const response = await client.send('post', URL, { role });
    expect(response.status, JSON.stringify(response.body.error)).toBe(200);
    const me = (await client.get('/auth/me')).body.data;
    expect(me.assignment.role).toBe(role);
    expect([...me.permissions].sort()).toEqual([...ROLE_PERMISSIONS[role]].sort());
    // Signing out ends it, so another role can be chosen.
    expect((await client.send('post', '/auth/logout')).status).toBe(200);
    expect((await client.get('/auth/me')).status).toBe(401);
  });

  it('enforces the role that was chosen', async () => {
    const caregiver = new Browser(app);
    await caregiver.send('post', URL, { role: 'CAREGIVER' });
    expect((await caregiver.get('/security/events')).status).toBe(403);
  });

  it('refuses unknown roles, foreign origins and accounts changed since seeding', async () => {
    const client = new Browser(app);
    expect((await client.send('post', URL, { role: 'ROOT' })).status).toBe(400);
    const foreign = await client.send(
      'post',
      URL,
      { role: 'NURSE' },
      {
        origin: 'https://example.test',
      },
    );
    expect(foreign.status).toBe(403);
    await world.prisma.user.update({
      where: { email: demoEmail('NURSE') },
      data: { mfaEnabledAt: new Date() },
    });
    const refused = await client.send('post', URL, { role: 'NURSE' });
    expect(refused.body.error.code).toBe('NO_DEVELOPMENT_ACCOUNT');
    await seed();
  });
});

describe('development login elsewhere', () => {
  it.each([
    ['production', { NODE_ENV: 'production' as const, DEV_LOGIN_ENABLED: true }],
    ['test mode', { NODE_ENV: 'test' as const, DEV_LOGIN_ENABLED: true }],
    [
      'development without the switch',
      { NODE_ENV: 'development' as const, DEV_LOGIN_ENABLED: false },
    ],
    [
      'a public address',
      {
        NODE_ENV: 'development' as const,
        DEV_LOGIN_ENABLED: true,
        APP_URL: 'https://care.example.test',
      },
    ],
  ])('does not exist in %s', async (_name, overrides) => {
    const env = testEnv(overrides);
    expect(developmentLoginEnabled(env)).toBe(false);
    const other = await createTestApp(env);
    try {
      expect((await new Browser(other).get(URL)).status).toBe(404);
      expect((await new Browser(other).send('post', URL, { role: 'SUPER_ADMIN' })).status).toBe(
        404,
      );
    } finally {
      await other.close();
    }
  });

  it('stops a production server that asks for it', () => {
    expect(() =>
      parseEnv({ ...process.env, NODE_ENV: 'production', DEV_LOGIN_ENABLED: 'true' }),
    ).toThrow(/DEV_LOGIN_ENABLED/);
  });
});
