import { createTransport } from 'nodemailer';
import { pino } from 'pino';
import { sendNotification } from 'web-push';
import { loadConfig, pushKeys } from './config.js';
import { startWorker } from './worker.js';

const config = loadConfig();
const logger = pino({ level: config.LOG_LEVEL, name: 'worker' });
const mailer = createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: config.SMTP_SECURE,
  auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
});
const keys = pushKeys(config);
const worker = await startWorker({
  redisUrl: config.REDIS_URL,
  prefix: config.QUEUE_PREFIX,
  email: { mailer, from: config.SMTP_FROM },
  push: keys
    ? {
        send: (subscription, payload) =>
          sendNotification(subscription, payload, {
            vapidDetails: keys,
            TTL: 3_600,
            timeout: 10_000,
          }),
      }
    : undefined,
  logger,
});
logger.info({ push: !!keys }, 'Worker started');

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'Worker stopping');
    worker.stop().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
