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
});

export type WorkerConfig = z.infer<typeof schema>;

export function parseConfig(source: Record<string, string | undefined>): WorkerConfig {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Variable names only; values may be secrets.
  const names = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new Error(`Invalid worker configuration: ${names}`);
}

export function loadConfig(): WorkerConfig {
  // Resolves to the repository root from both `src` and `dist`.
  const file = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
  return parseConfig(process.env);
}
