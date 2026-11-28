import { describe, expect, it } from 'vitest';
import { lastMonths } from './platform.service.js';

describe('lastMonths', () => {
  it('crosses year boundaries without skipping short months', () => {
    expect(lastMonths(4, new Date('2027-02-28T23:00:00Z'))).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(lastMonths(3, new Date('2026-03-31T12:00:00Z'))).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });
});
