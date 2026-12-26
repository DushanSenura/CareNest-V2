import { describe, expect, it } from 'vitest';
import { prunable } from './backup-retention.js';

const now = new Date('2030-01-31T00:00:00Z');
const job = (daysAgo: number, verified = true) => ({
  id: String(daysAgo),
  fileName: `b${daysAgo}`,
  startedAt: new Date(now.getTime() - daysAgo * 86_400_000),
  verifiedAt: verified ? now : null,
});
const days = (count: number, verified = true) =>
  Array.from({ length: count }, (_, index) => job(index, verified));

describe('backup retention', () => {
  it('keeps everything unless a number of days is set', () => {
    expect(prunable(days(30), 0, now)).toEqual([]);
  });

  it('removes only what is older than the limit', () => {
    expect(prunable(days(12), 9, now)).toEqual(['b10', 'b11']);
  });

  it('never removes the newest verified backups, however old', () => {
    expect(prunable(days(10), 1, now)).toEqual(['b7', 'b8', 'b9']);
  });

  it('removes nothing while verification is not working', () => {
    expect(prunable(days(30, false), 1, now)).toEqual([]);
  });
});
