import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { type EmailJob, QUEUES } from '@carenest/constants';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../../config/env.js';
import { RedisService } from '../redis/redis.service.js';

/** Hands email to the worker, which retries delivery. */
@Injectable()
export class EmailQueue implements OnModuleDestroy {
  private readonly logger = new Logger(EmailQueue.name);
  private readonly queue: Queue<EmailJob>;

  constructor(redis: RedisService, @Inject(ENV) env: Env) {
    this.queue = new Queue<EmailJob>(QUEUES.email, {
      connection: redis.client,
      prefix: env.QUEUE_PREFIX,
    });
    this.queue.on('error', (error) => this.logger.warn(`Email queue: ${error.name}`));
  }

  /**
   * Never fails the caller: an unavailable queue is logged and the user can request again.
   * Says whether the message was queued, which is not the same as delivered.
   */
  async send(job: EmailJob, jobId?: string): Promise<boolean> {
    try {
      await this.queue.add(job.template, job, {
        jobId,
        attempts: 5,
        backoff: { type: 'exponential', delay: 5_000 },
        // Payloads can contain single-use links, so they are not retained.
        removeOnComplete: true,
        removeOnFail: { age: 3_600 },
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Could not queue ${job.template}: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}
