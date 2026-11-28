import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.js';

const valid = {
  REDIS_URL: 'redis://localhost:6390',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  SMTP_FROM: 'CareNest <no-reply@carenest.local>',
};

describe('parseConfig', () => {
  it('applies defaults', () => {
    expect(parseConfig(valid)).toMatchObject({
      LOG_LEVEL: 'info',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      QUEUE_PREFIX: 'carenest',
    });
  });

  it('rejects other protocols without echoing the value', () => {
    const run = () => parseConfig({ ...valid, REDIS_URL: 'http://user:hunter2@host' });
    expect(run).toThrow('REDIS_URL');
    expect(run).not.toThrow('hunter2');
  });
});
