export const APP = {
  name: 'CareNest',
  fullName: 'CareNest — Senior Residence Management System',
  shortName: 'SRMS',
  version: '2.0.0',
  developer: 'NovaCore Techs',
  description:
    'Senior residence management for resident records, clinical care, staffing, operations and finance.',
} as const;

export const API_PREFIX = 'api';
export const API_VERSION = '1';
export const API_BASE_PATH = `/${API_PREFIX}/v${API_VERSION}`;

/** Header that correlates one request across the web app, API, logs and (later) audit records. */
export const REQUEST_ID_HEADER = 'x-request-id';

export const QUEUES = {
  system: 'system',
  email: 'email',
  push: 'push',
  /** Processed by the API, which owns the database. */
  dailyReports: 'daily-reports',
} as const;

export const QUEUE_PREFIX = 'carenest';

export type EmailTemplate =
  | 'password-reset'
  | 'email-verification'
  | 'account-locked'
  | 'email-changed'
  | 'password-changed'
  | 'test-message'
  | 'invoice-reminder'
  | 'notification';

/** Payload of a job on the email queue. */
export interface EmailJob {
  template: EmailTemplate;
  to: string;
  firstName: string;
  /** Contains a single-use token for reset and verification messages. */
  link?: string;
  /** Only for reminders: what is owed. No resident details travel by email. */
  invoice?: { number: string; balance: string; currency: string; dueOn: string };
}

/** Payload of a job on the push queue. The message itself says nothing but that one waits. */
export interface PushJob {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** A path of the web app to open. */
  path: string;
}

export const AUTH_COOKIES = {
  access: 'cn_access',
  refresh: 'cn_refresh',
  csrf: 'cn_csrf',
} as const;

export const CSRF_HEADER = 'x-csrf-token';

export const SESSION_POLICY = {
  accessTokenSeconds: 10 * 60,
  standard: { idleMinutes: 30, absoluteHours: 12 },
  remembered: { idleMinutes: 7 * 24 * 60, absoluteHours: 30 * 24 },
  /** A just-rotated refresh token replayed within this window is treated as a race, not theft. */
  refreshRaceSeconds: 10,
} as const;

export const LOCKOUT_POLICY = { maxFailures: 5, lockMinutes: 15 } as const;

export const TOKEN_LIFETIME_MINUTES = {
  passwordReset: 30,
  emailVerification: 24 * 60,
  mfaChallenge: 5,
} as const;

export const SYSTEM_JOBS = { heartbeat: 'heartbeat' } as const;

export const WORKER_HEARTBEAT = {
  key: 'carenest:worker:heartbeat',
  intervalMs: 15_000,
  ttlSeconds: 60,
} as const;
