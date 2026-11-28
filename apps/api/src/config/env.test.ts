import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://user:s3cret@localhost:5440/carenest',
  REDIS_URL: 'redis://:s3cret@localhost:6390',
  S3_ENDPOINT: 'http://localhost:9100',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'a-long-secret',
  S3_BUCKET: 'carenest-private',
  JWT_ACCESS_SECRET: 'j'.repeat(32),
  CSRF_SECRET: 'c'.repeat(32),
  MFA_ENCRYPTION_KEY: 'ab'.repeat(32),
  AUDIT_HMAC_KEY: 'a'.repeat(32),
};

describe('parseEnv', () => {
  it('applies safe defaults', () => {
    expect(parseEnv(valid)).toMatchObject({
      API_HOST: '127.0.0.1',
      API_PORT: 4000,
      API_DOCS_ENABLED: false,
      TRUST_PROXY_HOPS: 0,
      WEB_ORIGINS: ['http://localhost:3000'],
    });
  });

  it('does not treat the string "false" as true', () => {
    expect(parseEnv({ ...valid, API_DOCS_ENABLED: 'false' }).API_DOCS_ENABLED).toBe(false);
  });

  it('rejects a wildcard CORS origin', () => {
    expect(() => parseEnv({ ...valid, WEB_ORIGINS: '*' })).toThrow('WEB_ORIGINS');
  });

  it('names missing variables without echoing values', () => {
    const run = () => parseEnv({ ...valid, DATABASE_URL: 'mysql://root:hunter2@db/x' });
    expect(run).toThrow('DATABASE_URL');
    expect(run).not.toThrow('hunter2');
  });

  it('forbids insecure cookies in production', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseEnv({ ...production, COOKIE_SECURE: 'false' })).toThrow('COOKIE_SECURE');
    expect(parseEnv(production).COOKIE_SECURE).toBe(true);
  });

  it('refuses example secrets in production', () => {
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', S3_SECRET_KEY: 'change-me-local-storage' }),
    ).toThrow('S3_SECRET_KEY');
  });
});
