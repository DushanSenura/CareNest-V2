import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};
const statusOf = async (call: PromiseLike<Response>) => (await call).status;

const request = {
  category: 'TECHNICAL',
  priority: 'NORMAL',
  subject: 'The calendar will not open',
  description: 'It stays blank.',
};

async function people() {
  const tenant = await world.tenant();
  const other = await world.tenant();
  const place = { organizationId: tenant.organizationId, facilityId: tenant.facilityId };
  const [nurse, caregiver, admin, outsider, platform] = await Promise.all([
    world.signedIn('NURSE', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('ADMIN', { organizationId: other.organizationId }),
    world.signedIn('SUPER_ADMIN'),
  ]);
  return { nurse, caregiver, admin, outsider, platform };
}

async function raise(browser: Awaited<ReturnType<typeof people>>['nurse']['browser']) {
  const { id } = await ok(browser.post('/support-tickets', request));
  return id as string;
}

describe('support tickets', () => {
  it('are visible only to their author and their own organization’s administrators', async () => {
    const { nurse, caregiver, admin, outsider, platform } = await people();
    const id = await raise(nurse.browser);

    expect((await ok(nurse.browser.get(`/support-tickets/${id}`))).may.manage).toBe(false);
    expect((await ok(admin.browser.get(`/support-tickets/${id}`))).may.manage).toBe(true);
    for (const stranger of [caregiver, outsider, platform]) {
      expect(await statusOf(stranger.browser.get(`/support-tickets/${id}`))).toBe(404);
    }
    const listed = await ok(outsider.browser.get('/support-tickets?view=managed&pageSize=100'));
    expect(listed.map((t: { id: string }) => t.id)).not.toContain(id);
    expect(await statusOf(nurse.browser.get('/support-tickets?view=managed'))).toBe(403);
  });

  it('hides internal notes from the author and refuses notes from them', async () => {
    const { nurse, admin } = await people();
    const id = await raise(nurse.browser);
    await ok(
      admin.browser.post(`/support-tickets/${id}/replies`, {
        message: 'Looks like the old browser.',
        internal: true,
        version: 1,
      }),
    );
    expect((await ok(nurse.browser.get(`/support-tickets/${id}`))).entries).toEqual([]);
    expect((await ok(admin.browser.get(`/support-tickets/${id}`))).entries).toHaveLength(1);
    const forbidden = nurse.browser.post(`/support-tickets/${id}/replies`, {
      message: 'A note',
      internal: true,
      version: 2,
    });
    expect(await statusOf(forbidden)).toBe(403);
  });

  it('lets only handlers change one, to another handler, once per version', async () => {
    const { nurse, admin, outsider } = await people();
    const id = await raise(nurse.browser);
    const change = {
      version: 1,
      status: 'WAITING',
      priority: 'HIGH',
      assigneeId: admin.user.id,
    };
    expect(await statusOf(nurse.browser.patch(`/support-tickets/${id}`, change))).toBe(403);
    expect(await statusOf(outsider.browser.patch(`/support-tickets/${id}`, change))).toBe(404);
    const wrong = { ...change, assigneeId: outsider.user.id };
    expect(await statusOf(admin.browser.patch(`/support-tickets/${id}`, wrong))).toBe(400);
    await ok(admin.browser.patch(`/support-tickets/${id}`, change));
    expect(await statusOf(admin.browser.patch(`/support-tickets/${id}`, change))).toBe(200);

    const stale = { ...change, status: 'RESOLVED' };
    expect(await statusOf(admin.browser.patch(`/support-tickets/${id}`, stale))).toBe(409);
    // An answer from the author brings a waiting ticket back.
    await ok(nurse.browser.post(`/support-tickets/${id}/replies`, { message: 'Yes', version: 2 }));
    expect((await ok(nurse.browser.get(`/support-tickets/${id}`))).status).toBe('OPEN');
  });

  it('reaches the platform only when an administrator passes it on', async () => {
    const { nurse, admin, platform } = await people();
    const id = await raise(nurse.browser);
    const escalation = { version: 1, reason: 'A fault in the application.' };
    expect(await statusOf(nurse.browser.post(`/support-tickets/${id}/escalate`, escalation))).toBe(
      403,
    );
    await ok(admin.browser.post(`/support-tickets/${id}/escalate`, escalation));
    expect((await ok(platform.browser.get(`/support-tickets/${id}`))).escalated).toBe(true);
    expect(
      await statusOf(
        admin.browser.post(`/support-tickets/${id}/escalate`, { ...escalation, version: 2 }),
      ),
    ).toBe(409);
  });

  it('can be closed by its author only, and then takes no more replies', async () => {
    const { nurse, admin } = await people();
    const id = await raise(nurse.browser);
    expect(await statusOf(admin.browser.post(`/support-tickets/${id}/close`, { version: 1 }))).toBe(
      404,
    );
    await ok(nurse.browser.post(`/support-tickets/${id}/close`, { version: 1 }));
    const late = nurse.browser.post(`/support-tickets/${id}/replies`, {
      message: 'More',
      version: 2,
    });
    expect(await statusOf(late)).toBe(409);
    const actions = await world.prisma.auditLog.findMany({
      where: { resourceId: id },
      select: { action: true },
    });
    expect(actions.map((a) => a.action).sort()).toEqual([
      'support.ticket_closed',
      'support.ticket_created',
    ]);
  });
});
