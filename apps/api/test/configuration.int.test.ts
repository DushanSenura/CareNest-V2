import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BackupPolicyService } from '../src/modules/configuration/backup-policy.service.js';
import { createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(async () => {
  await world.prisma.platformSetting.deleteMany({ where: { key: 'backup_policy' } });
  await app.close();
});

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};

const choices = {
  displayName: 'Fictional Care Group',
  defaultTimezone: 'Asia/Colombo',
  offlineCare: true,
  carePlanSecondReview: false,
};

describe('organization settings', () => {
  it('belong to the whole organization and stay inside it', async () => {
    const [mine, theirs] = await Promise.all([world.tenant(), world.tenant()]);
    const admin = await world.signedIn('ADMIN', { organizationId: mine.organizationId });
    const other = await world.signedIn('ADMIN', { organizationId: theirs.organizationId });
    expect(await ok(admin.browser.get('/organization-settings'))).toMatchObject({
      offlineCare: false,
      version: 0,
      storage: { usedBytes: 0, limitBytes: null },
    });
    await ok(admin.browser.put('/organization-settings', { ...choices, version: 0 }));
    expect(await ok(other.browser.get('/organization-settings'))).toMatchObject({
      displayName: null,
      offlineCare: false,
    });
    expect(
      (await admin.browser.put('/organization-settings', { ...choices, version: 0 })).status,
    ).toBe(409);
    const manager = await world.signedIn('FACILITY_MANAGER', {
      organizationId: mine.organizationId,
      facilityId: mine.facilityId,
    });
    expect(
      (await manager.browser.put('/organization-settings', { ...choices, version: 1 })).body.error
        ?.code,
    ).toBe('ORGANIZATION_ONLY');
  });
});

describe('backup policy', () => {
  it('is the platform administrator’s, and overdue backups are reported', async () => {
    const owner = await world.signedIn('SUPER_ADMIN');
    const tenant = await world.tenant();
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    expect((await admin.browser.get('/platform/backup-policy')).status).toBe(403);
    await world.prisma.platformSetting.deleteMany({ where: { key: 'backup_policy' } });
    expect(await ok(owner.browser.get('/platform/backup-policy'))).toEqual({
      everyHours: 24,
      keepDays: 0,
      version: 0,
    });
    await ok(
      owner.browser.put('/platform/backup-policy', { everyHours: 12, keepDays: 30, version: 0 }),
    );
    const service = app.get(BackupPolicyService);
    const job = await world.prisma.backupJob.create({
      data: { fileName: `test-${randomUUID()}.dump`, status: 'FAILED' },
    });
    expect(await service.warnIfOverdue()).toBe(true);
    expect(
      await world.prisma.notification.count({ where: { userId: owner.user.id, path: 'backups' } }),
    ).toBe(1);
    await world.prisma.backupJob.delete({ where: { id: job.id } });
  });
});
