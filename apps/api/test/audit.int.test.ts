import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AuditService } from '../src/modules/audit-logs/audit.service.js';
import { createTestApp, testEnv } from './support.js';

describe('audit log', () => {
  let app: NestExpressApplication;
  let audit: AuditService;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp(testEnv());
    audit = app.get(AuditService);
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const event = { category: 'SECURITY', action: 'test.event', resourceType: 'test' } as const;

  it('keeps one unbroken chain under concurrent writes', async () => {
    await Promise.all(
      Array.from({ length: 15 }, (_, index) =>
        audit.record({ ...event, metadata: { index, nested: ['b', 'a'] } }, null),
      ),
    );
    // Several batches; the test database keeps the records of earlier runs.
    const result = await audit.verifyChain(500);
    expect(result.brokenAt).toBeNull();
    expect(result.checked).toBeGreaterThanOrEqual(15);
  });

  it('is rolled back together with the change it describes', async () => {
    const action = `test.rollback.${Date.now()}`;
    await prisma
      .$transaction(async (tx) => {
        await audit.record({ ...event, action }, null, tx);
        throw new Error('rollback');
      })
      .catch(() => undefined);
    expect(await prisma.auditLog.count({ where: { action } })).toBe(0);
    expect((await audit.verifyChain()).brokenAt).toBeNull();
  });

  it('cannot be updated, deleted or truncated', async () => {
    await audit.record(event, null);
    await expect(prisma.auditLog.updateMany({ data: { action: 'rewritten' } })).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);
    // Refused outright because reviews refer to it, and by the trigger when they are included.
    await expect(prisma.$executeRaw`TRUNCATE audit_logs`).rejects.toThrow(/foreign key/);
    await expect(prisma.$executeRaw`TRUNCATE audit_logs CASCADE`).rejects.toThrow(/append-only/);
  });

  it('detects tampering by someone who bypasses the triggers', async () => {
    await audit.record(event, null);
    await audit.record(event, null);
    const [, target] = await prisma.auditLog.findMany({
      orderBy: { sequence: 'desc' },
      take: 2,
    });
    const tamper = async (outcome: 'SUCCESS' | 'DENIED') => {
      await prisma.$transaction([
        prisma.$executeRaw`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update_delete`,
        prisma.auditLog.update({ where: { id: target!.id }, data: { outcome } }),
        prisma.$executeRaw`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_update_delete`,
      ]);
    };
    await tamper('DENIED');
    try {
      expect((await audit.verifyChain()).brokenAt).toBe(target!.sequence.toString());
    } finally {
      await tamper('SUCCESS');
    }
    expect((await audit.verifyChain()).brokenAt).toBeNull();
  });
});
