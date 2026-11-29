import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { type PushJob, QUEUES } from '@carenest/constants';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../../config/env.js';
import { RedisService } from '../redis/redis.service.js';

/** Hands push messages to the worker, which retries delivery. */
@Injectable()
export class PushQueue implements OnModuleDestroy {
  private readonly logger = new Logger(PushQueue.name);
  private readonly queue: Queue<PushJob>;

  constructor(redis: RedisService, @Inject(ENV) env: Env) {
    this.queue = new Queue<PushJob>(QUEUES.push, {
      connection: redis.client,
      prefix: env.QUEUE_PREFIX,
    });
    this.queue.on('error', (error) => this.logger.warn(`Push queue: ${error.name}`));
  }

  /** Never fails the caller. */
  async send(job: PushJob, jobId: string): Promise<void> {
    try {
      await this.queue.add('push', job, {
        jobId,
        attempts: 4,
        backoff: { type: 'exponential', delay: 5_000 },
        // Subscription keys are not retained.
        removeOnComplete: true,
        removeOnFail: { age: 3_600 },
      });
    } catch (error) {
      this.logger.error(`Could not queue push: ${error instanceof Error ? error.name : 'unknown'}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
