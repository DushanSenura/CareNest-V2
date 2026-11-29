import { describe, expect, it } from 'vitest';
import { isOvernight, localParts, shiftSpan, zonedInstant } from './time.js';

describe('facility time', () => {
  it('converts a wall-clock time to the instant in that zone', () => {
    expect(zonedInstant('2026-03-10', '08:30', 'Asia/Colombo').toISOString()).toBe(
      '2026-03-10T03:00:00.000Z',
    );
    expect(zonedInstant('2026-03-10', '00:00', 'UTC').toISOString()).toBe(
      '2026-03-10T00:00:00.000Z',
    );
  });

  it('follows clock changes', () => {
    // London moves forward on 29 March 2026.
    expect(zonedInstant('2026-03-28', '09:00', 'Europe/London').toISOString()).toBe(
      '2026-03-28T09:00:00.000Z',
    );
    expect(zonedInstant('2026-03-29', '09:00', 'Europe/London').toISOString()).toBe(
      '2026-03-29T08:00:00.000Z',
    );
    const night = shiftSpan('2026-03-28', '22:00', '07:00', 'Europe/London');
    expect((night.endsAt.getTime() - night.startsAt.getTime()) / 3_600_000).toBe(8);
  });

  it('treats an earlier end as the next day', () => {
    expect(isOvernight('22:00', '06:00')).toBe(true);
    expect(isOvernight('06:00', '14:00')).toBe(false);
    const span = shiftSpan('2026-03-10', '22:00', '06:00', 'UTC');
    expect(span.endsAt.toISOString()).toBe('2026-03-11T06:00:00.000Z');
  });

  it('reads an instant back as a day and time', () => {
    expect(localParts(new Date('2026-03-10T20:15:00Z'), 'Asia/Colombo')).toEqual({
      date: '2026-03-11',
      time: '01:45',
    });
  });
});
