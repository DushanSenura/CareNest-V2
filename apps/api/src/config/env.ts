import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    WEB_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((list) => list.split(',').map((origin) => origin.trim()))
      .pipe(z.array(z.url({ protocol: /^https?$/ })).min(1)),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    API_DOCS_ENABLED: flag.default(false),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(8),
    S3_BUCKET: z.string().min(3).max(63),
    S3_FORCE_PATH_STYLE: flag.default(true),
    /** A ClamAV daemon. When set, uploads are scanned and refused if they cannot be. */
    CLAMAV_HOST: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    JWT_ACCESS_SECRET: z.string().min(32),
    CSRF_SECRET: z.string().min(32),
    MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'Must be 64 hexadecimal characters'),
    AUDIT_HMAC_KEY: z.string().min(32),
    COOKIE_SECURE: flag.optional(),
    AUTH_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
    APP_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
    /** Password of the fictional accounts created by the development seed. */
    DEMO_PASSWORD: z.string().min(12).optional(),
    /** Public half of the web push key pair; without both halves push is unavailable. */
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    /**
     * Set only once an AI provider's contract, consent, privacy and security requirements are
     * satisfied. Until then no record about a person is ever sent to a model.
     */
    AI_CLINICAL_PROCESSING_APPROVED: flag.default(false),
    /**
     * Lets a platform administrator add roles to their own account to test them. For
     * development and test installations; refused in production.
     */
    ROLE_TESTING_ENABLED: flag.default(false),
    /**
     * Adds sign-in as a seeded test account without a password. Honoured only in development on a
     * local address; refused in production.
     */
    DEV_LOGIN_ENABLED: flag.default(false),
    /** Enables `/metrics` for a monitoring system that presents this value. */
    METRICS_TOKEN: z
      .string()
      .optional()
      .transform((value) => (value && value.length >= 32 ? value : undefined)),
    /** Namespace for queues and rate-limit counters. */
    QUEUE_PREFIX: z.string().min(1).default('carenest'),
  })
  .superRefine((env, context) => {
    const reject = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });

    if (env.NODE_ENV !== 'production') return;

    for (const key of [
      'DATABASE_URL',
      'REDIS_URL',
      'S3_SECRET_KEY',
      'JWT_ACCESS_SECRET',
      'CSRF_SECRET',
      'AUDIT_HMAC_KEY',
    ] as const) {
      if (env[key].includes('change-me')) {
        reject(key, 'Example secret must be replaced in production');
      }
    }
    if (env.ROLE_TESTING_ENABLED) {
      reject('ROLE_TESTING_ENABLED', 'Role testing must be off in production');
    }
    if (env.DEV_LOGIN_ENABLED) {
      reject('DEV_LOGIN_ENABLED', 'Development login must be off in production');
    }
    if (env.COOKIE_SECURE === false) {
      reject('COOKIE_SECURE', 'Cookies must be secure in production');
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
  }));

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

const isLocalAddress = (url: string) => {
  const { hostname } = new URL(url);
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || hostname.endsWith('.localhost');
};

/**
 * All of it must hold: asked for, development mode (not merely "not production") and every web
 * address local, so a server that forgot `NODE_ENV` on a real domain still has no such door.
 */
export const developmentLoginEnabled = (env: Env): boolean =>
  env.DEV_LOGIN_ENABLED &&
  env.NODE_ENV === 'development' &&
  [env.APP_URL, ...env.WEB_ORIGINS].every(isLocalAddress);

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  // Report variable names and reasons only; values may be secrets.
  const problems = result.error.issues
    .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${problems}`);
}

/** Loads the repository `.env` if present (real environment variables win), then validates. */
export function loadEnv(): Env {
  // Resolves to the repository root from both `src/config` and `dist/config`.
  const file = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
  return parseEnv(process.env);
}
