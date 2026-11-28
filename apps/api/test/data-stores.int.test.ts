import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { StorageService } from '../src/infrastructure/storage/storage.service.js';
import { testEnv } from './support.js';

const env = testEnv();

describe('tenant hierarchy constraints', () => {
  const prisma = new PrismaService(env);
  afterAll(() => prisma.$disconnect());

  const ROLLBACK = new Error('rollback');

  /** Runs the work in a transaction that is always rolled back, leaving no test data. */
  async function inRolledBackTransaction(
    work: (tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) => Promise<void>,
  ) {
    await prisma
      .$transaction(async (tx) => {
        await work(tx);
        throw ROLLBACK;
      })
      .catch((error: unknown) => {
        if (error !== ROLLBACK) throw error;
      });
  }

  async function seedTwoTenants(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) {
    const create = () =>
      tx.organization.create({
        data: {
          name: 'Fictional Org',
          slug: `test-${randomUUID()}`,
          facilities: { create: { code: 'F1', name: 'Facility', timezone: 'UTC' } },
        },
        include: { facilities: true },
      });
    return [await create(), await create()] as const;
  }

  it('rejects a branch that points at another organization’s facility', async () => {
    await expect(
      inRolledBackTransaction(async (tx) => {
        const [first, second] = await seedTwoTenants(tx);
        await tx.branch.create({
          data: {
            organizationId: first.id,
            facilityId: second.facilities[0]!.id,
            code: 'B1',
            name: 'Cross-tenant',
          },
        });
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('rejects negative capacity', async () => {
    await expect(
      inRolledBackTransaction(async (tx) => {
        const [first] = await seedTwoTenants(tx);
        await tx.facility.update({
          where: { id: first.facilities[0]!.id },
          data: { capacity: -1 },
        });
      }),
    ).rejects.toThrow(/facilities_capacity_check/);
  });
});

describe('object storage privacy', () => {
  const storage = new StorageService(env);
  afterAll(() => storage.onModuleDestroy());

  it('refuses anonymous downloads', async () => {
    const Key = `integration-test/${randomUUID()}.txt`;
    await storage.client.send(
      new PutObjectCommand({ Bucket: storage.bucket, Key, Body: 'fictional' }),
    );
    try {
      const response = await fetch(`${env.S3_ENDPOINT}/${storage.bucket}/${Key}`);
      expect(response.status).toBe(403);
    } finally {
      await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key }));
    }
  });
});
