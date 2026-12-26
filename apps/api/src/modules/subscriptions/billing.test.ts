import { describe, expect, it } from 'vitest';
import { periodEnd } from './billing.service.js';

describe('billing month', () => {
  it('ends the day before the same day of the next month', () => {
    expect(periodEnd('2026-03-15')).toBe('2026-04-14');
    expect(periodEnd('2026-12-01')).toBe('2026-12-31');
  });

  it('keeps within a short month', () => {
    expect(periodEnd('2026-01-31')).toBe('2026-02-27');
  });
});
