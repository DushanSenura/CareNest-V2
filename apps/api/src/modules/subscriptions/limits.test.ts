import { describe, expect, it } from 'vitest';
import { expiryOf, GRACE_DAYS } from './limits.js';

const now = new Date('2026-06-30T12:00:00Z');
const daysAgo = (days: number) => {
  const date = new Date('2026-06-30T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days);
  return date;
};

describe('subscription expiry', () => {
  it('covers the whole last day', () => {
    expect(expiryOf(null, now)).toBe('NONE');
    expect(expiryOf(daysAgo(0), now)).toBe('NONE');
    expect(expiryOf(daysAgo(-10), now)).toBe('NONE');
  });

  it('allows a grace period before lapsing', () => {
    expect(expiryOf(daysAgo(1), now)).toBe('GRACE');
    expect(expiryOf(daysAgo(GRACE_DAYS), now)).toBe('GRACE');
    expect(expiryOf(daysAgo(GRACE_DAYS + 1), now)).toBe('LAPSED');
  });
});
