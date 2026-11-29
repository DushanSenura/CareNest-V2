import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  QUEUE_PREFIX: z.string().min(1).default('carenest'),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535),
  SMTP_SECURE: flag.default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().min(3),
  // Without a valid key pair, push messages are not sent.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@carenest.local'),
});

export type WorkerConfig = z.infer<typeof schema>;

export function parseConfig(source: Record<string, string | undefined>): WorkerConfig {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Variable names only; values may be secrets.
  const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new Error(`Invalid worker configuration: ${names}`);
}

/** The key pair, when both halves have the shape of real keys. */
export function pushKeys(config: WorkerConfig) {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = config;
  return /^[A-Za-z0-9_-]{87}$/.test(publicKey ?? '') && /^[A-Za-z0-9_-]{43}$/.test(privateKey ?? '')
    ? { subject: config.VAPID_SUBJECT, publicKey: publicKey!, privateKey: privateKey! }
    : null;
}

export function loadConfig(): WorkerConfig {
  // Resolves to the repository root from both `src` and `dist`.
  const file = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
  return parseConfig(process.env);
}
