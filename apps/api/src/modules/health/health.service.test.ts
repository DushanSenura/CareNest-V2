import { Logger } from '@nestjs/common';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import { CHECK_TIMEOUT_MS, HealthService } from './health.service.js';

const up = async () => {};
const down = async () => {
  throw new Error('refused');
};
const hang = () => new Promise<void>(() => {});

function service(database: () => Promise<void>, cache = up, storage = up) {
  return new HealthService(
    { ping: database } as unknown as PrismaService,
    { ping: cache } as unknown as RedisService,
    { ping: storage } as unknown as StorageService,
  );
}

describe('HealthService.readiness', () => {
  beforeAll(() => Logger.overrideLogger(false));
  afterEach(() => vi.restoreAllMocks());

  it('is ready when every dependency responds', async () => {
    await expect(service(up).readiness()).resolves.toEqual({
      status: 'ready',
      dependencies: { database: 'up', cache: 'up', storage: 'up' },
    });
  });

  it('reports exactly the failing dependency', async () => {
    await expect(service(up, down).readiness()).resolves.toEqual({
      status: 'unavailable',
      dependencies: { database: 'up', cache: 'down', storage: 'up' },
    });
  });

  it(
    'does not hang on an unresponsive dependency',
    async () => {
      const report = await service(hang).readiness();
      expect(report.dependencies.database).toBe('down');
    },
    CHECK_TIMEOUT_MS + 2_000,
  );
});
