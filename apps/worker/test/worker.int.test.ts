import { randomUUID } from 'node:crypto';
import { QUEUES, WORKER_HEARTBEAT } from '@carenest/constants';
import { Queue } from 'bullmq';
import { createTransport } from 'nodemailer';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { startWorker } from '../src/worker.js';

describe('worker', () => {
  it('processes the heartbeat and delivers queued email', async () => {
    const config = loadConfig();
    const prefix = `carenest-test-${randomUUID()}`;
    const address = `${randomUUID()}@example.test`;
    const started = Date.now();
    const mailer = createTransport({ host: config.SMTP_HOST, port: config.SMTP_PORT });
    const worker = await startWorker({
      redisUrl: config.REDIS_URL,
      logger: pino({ level: 'silent' }),
      email: { mailer, from: config.SMTP_FROM },
      prefix,
      heartbeatIntervalMs: 500,
    });
    const emails = new Queue(QUEUES.email, { connection: worker.connection, prefix });
    try {
      await emails.add('password-changed', {
        template: 'password-changed',
        to: address,
        firstName: 'Fictional',
      });
      await vi.waitFor(
        async () => {
          const value = await worker.connection.get(WORKER_HEARTBEAT.key);
          expect(Date.parse(value ?? '')).toBeGreaterThanOrEqual(started);

          const mailpit = `http://127.0.0.1:${process.env.MAILPIT_UI_PORT ?? 8025}`;
          const response = await fetch(`${mailpit}/api/v1/search?query=to:${address}`);
          const found = (await response.json()) as { messages: { Subject: string }[] };
          expect(found.messages.map((m) => m.Subject)).toEqual(['CareNest password changed']);
        },
        { timeout: 15_000, interval: 250 },
      );
      expect(await worker.connection.ttl(WORKER_HEARTBEAT.key)).toBeGreaterThan(0);
    } finally {
      await emails.obliterate({ force: true });
      await emails.close();
      await worker.queue.obliterate({ force: true });
      await worker.stop();
    }
  });
});
