import { QUEUE_PREFIX, QUEUES, SYSTEM_JOBS, WORKER_HEARTBEAT } from '@carenest/constants';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { createEmailProcessor, type Mailer } from './processors/email.processor.js';
import { createPushProcessor, type PushSender } from './processors/push.processor.js';
import { createSystemProcessor } from './processors/system.processor.js';

export interface WorkerOptions {
  redisUrl: string;
  logger: Logger;
  email: { mailer: Mailer; from: string };
  /** Absent when the installation has no push keys. */
  push?: PushSender;
  /** Queue key prefix; tests use their own to stay isolated from a running worker. */
  prefix?: string;
  heartbeatIntervalMs?: number;
}

export async function startWorker({
  redisUrl,
  logger,
  email,
  push,
  prefix = QUEUE_PREFIX,
  heartbeatIntervalMs = WORKER_HEARTBEAT.intervalMs,
}: WorkerOptions) {
  // BullMQ requires unlimited retries on blocking connections.
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  connection.on('error', (error: Error) => logger.warn({ type: error.name }, 'Redis error'));

  const queue = new Queue(QUEUES.system, { connection, prefix });
  const workers = [
    new Worker(QUEUES.system, createSystemProcessor(connection), { connection, prefix }),
    new Worker(QUEUES.email, createEmailProcessor(email.mailer, email.from), {
      connection,
      prefix,
      concurrency: 5,
    }),
  ];
  if (push) {
    workers.push(
      new Worker(QUEUES.push, createPushProcessor(push), { connection, prefix, concurrency: 5 }),
    );
  }
  for (const worker of workers) {
    // Job data holds addresses and single-use links, so it is never logged.
    worker.on('failed', (job, error) =>
      logger.error({ jobId: job?.id, jobName: job?.name, type: error.name }, 'Job failed'),
    );
    worker.on('error', (error) => logger.warn({ type: error.name }, 'Worker error'));
  }

  // Idempotent: restarting or scaling workers keeps a single schedule.
  await queue.upsertJobScheduler(
    SYSTEM_JOBS.heartbeat,
    { every: heartbeatIntervalMs },
    { name: SYSTEM_JOBS.heartbeat, opts: { removeOnComplete: true, removeOnFail: 50 } },
  );

  return {
    queue,
    connection,
    async stop() {
      await Promise.all(workers.map((worker) => worker.close()));
      await queue.close();
      await connection.quit();
    },
  };
}
