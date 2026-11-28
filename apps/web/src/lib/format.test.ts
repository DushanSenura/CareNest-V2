import { describe, expect, it } from 'vitest';
import { describeDevice, humanise } from './format';

describe('formatting', () => {
  it('humanises identifiers', () => {
    expect(humanise('auth.login_failed')).toBe('Login failed');
    expect(humanise('SUSPENDED')).toBe('Suspended');
  });

  it('describes devices', () => {
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0) Chrome/150 Safari/537 Edg/150')).toBe(
      'Edge on Windows',
    );
    expect(describeDevice(null)).toBe('Unknown device');
  });
});
