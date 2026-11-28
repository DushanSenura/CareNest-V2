import { Injectable, Logger } from '@nestjs/common';
import type { DependencyName, DependencyStatus, ReadinessReport } from '@carenest/types';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';

export const CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly database: PrismaService,
    private readonly cache: RedisService,
    private readonly storage: StorageService,
  ) {}

  async readiness(): Promise<ReadinessReport> {
    const [database, cache, storage] = await Promise.all([
      this.check('database', () => this.database.ping()),
      this.check('cache', () => this.cache.ping()),
      this.check('storage', (signal) => this.storage.ping(signal)),
    ]);
    const dependencies = { database, cache, storage };
    const ready = Object.values(dependencies).every((status) => status === 'up');
    return { status: ready ? 'ready' : 'unavailable', dependencies };
  }

  private async check(
    name: DependencyName,
    probe: (signal: AbortSignal) => Promise<void>,
  ): Promise<DependencyStatus> {
    const signal = AbortSignal.timeout(CHECK_TIMEOUT_MS);
    const timedOut = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    try {
      await Promise.race([probe(signal), timedOut]);
      return 'up';
    } catch (error) {
      // Only the error type: connection errors can include credentials in their message.
      this.logger.warn(`${name} check failed: ${error instanceof Error ? error.name : 'unknown'}`);
      return 'down';
    }
  }
}
