import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { type EmailJob, QUEUES } from '@carenest/constants';
import type { Role } from '@carenest/permissions';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type Env, loadEnv } from '../src/config/env.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { RedisService } from '../src/infrastructure/redis/redis.service.js';
import { PasswordService } from '../src/modules/auth/password.service.js';

export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'quiet harbour lantern 42';

export function testEnv(overrides: Partial<Env> = {}): Env {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Integration tests must never run against a production environment.');
  }
  return { ...env, LOG_LEVEL: 'silent', WEB_ORIGINS: [ORIGIN], ...overrides };
}

export async function createTestApp(env: Env): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(env)],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app, env);
  await app.init();
  await resetRateLimits(app, env);
  return app;
}

/**
 * Every test signs in from one address, and files run back to back, so one file's requests would
 * count against the next. The limits themselves stay as they are in the product.
 */
async function resetRateLimits(app: NestExpressApplication, env: Env): Promise<void> {
  const redis = app.get(RedisService).client;
  const keys = await redis.keys(`${env.QUEUE_PREFIX}:throttle:*`);
  if (keys.length) await redis.del(...keys);
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Behaves like one browser: keeps cookies, sends its origin and the CSRF header. */
export class Browser {
  readonly cookies = new Map<string, string>();

  constructor(private readonly app: NestExpressApplication) {}

  async send(
    method: Method,
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const csrf = this.cookies.get('cn_csrf');
    const agent = request(this.app.getHttpServer());
    const call = agent[method](`/api/v1${path}`).set({
      origin: ORIGIN,
      cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...headers,
    });
    const response = await (body ? call.send(body) : call);
    for (const line of ([] as string[]).concat(response.headers['set-cookie'] ?? [])) {
      const [pair = ''] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  get = (path: string): Promise<Response> => this.send('get', path);
  post = (path: string, body?: object, headers?: Record<string, string>): Promise<Response> =>
    this.send('post', path, body, headers);
  put = (path: string, body?: object): Promise<Response> => this.send('put', path, body);
  patch = (path: string, body?: object): Promise<Response> => this.send('patch', path, body);
  delete = (path: string): Promise<Response> => this.send('delete', path);

  login(email: string, password = PASSWORD, rememberMe = false): Promise<Response> {
    return this.post('/auth/login', { email, password, rememberMe });
  }
}

export interface Tenant {
  organizationId: string;
  facilityId: string;
  branchId: string;
}

/** Fictional fixtures written directly to the test database. */
export class World {
  readonly prisma: PrismaService;
  private passwordHash?: string;

  constructor(readonly app: NestExpressApplication) {
    this.prisma = app.get(PrismaService);
  }

  async tenant(): Promise<Tenant> {
    const organization = await this.prisma.organization.create({
      data: { name: 'Fictional Care', slug: `t-${randomUUID()}` },
    });
    const facility = await this.facility(organization.id);
    return { organizationId: organization.id, ...facility };
  }

  async facility(organizationId: string) {
    const facility = await this.prisma.facility.create({
      data: { organizationId, code: code(), name: 'Fictional House', timezone: 'UTC' },
    });
    const branch = await this.prisma.branch.create({
      data: { organizationId, facilityId: facility.id, code: code(), name: 'Wing' },
    });
    return { facilityId: facility.id, branchId: branch.id };
  }

  async user(
    role: Role,
    scope: Partial<Tenant> = {},
    data: { mustChangePassword?: boolean; email?: string } = {},
  ) {
    this.passwordHash ??= await this.app.get(PasswordService).hash(PASSWORD);
    return this.prisma.user.create({
      data: {
        email: data.email ?? `${randomUUID()}@example.test`,
        firstName: 'Fictional',
        lastName: role,
        passwordHash: this.passwordHash,
        mustChangePassword: data.mustChangePassword,
        emailVerifiedAt: new Date(),
        assignments: {
          create: {
            isPrimary: true,
            roleKey: role,
            organizationId: scope.organizationId,
            facilityId: scope.facilityId,
            branchId: scope.branchId,
          },
        },
      },
    });
  }

  async signedIn(role: Role, scope: Partial<Tenant> = {}) {
    const user = await this.user(role, scope);
    const browser = new Browser(this.app);
    const response = await browser.login(user.email);
    if (response.status !== 200) throw new Error(`Sign-in failed: ${response.status}`);
    return { user, browser };
  }

  /** Email jobs waiting for a worker, newest last. */
  async emails(to: string): Promise<EmailJob[]> {
    const env = testEnv();
    const queue = new Queue<EmailJob>(QUEUES.email, {
      connection: this.app.get(RedisService).client,
      prefix: env.QUEUE_PREFIX,
    });
    const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized'], 0, -1, true);
    await queue.close();
    return jobs.map((job) => job.data).filter((job) => job.to === to);
  }

  async linkToken(to: string, template: EmailJob['template']): Promise<string> {
    const job = (await this.emails(to)).filter((email) => email.template === template).at(-1);
    const token = new URLSearchParams(new URL(job?.link ?? 'http://x').hash.slice(1)).get('token');
    if (!token) throw new Error(`No ${template} link was queued`);
    return token;
  }
}

const code = () => randomUUID().slice(0, 8).toUpperCase();
