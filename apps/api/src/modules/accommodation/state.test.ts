import { describe, expect, it } from 'vitest';
import { addDays, bedStatus, reservationCovers, stayCovers, todayIn, totalsOf } from './state.js';

const free = {
  occupied: false,
  condition: 'IN_SERVICE' as const,
  roomInService: true,
  reserved: false,
};

describe('bed status', () => {
  it('puts the person first, then the physical state, then reservations', () => {
    expect(bedStatus(free)).toBe('AVAILABLE');
    expect(bedStatus({ ...free, reserved: true })).toBe('RESERVED');
    expect(bedStatus({ ...free, reserved: true, roomInService: false })).toBe('UNAVAILABLE');
    expect(bedStatus({ ...free, condition: 'MAINTENANCE', roomInService: false })).toBe(
      'MAINTENANCE',
    );
    expect(bedStatus({ ...free, occupied: true, roomInService: false })).toBe('OCCUPIED');
  });

  it('counts every bed exactly once', () => {
    const totals = totalsOf(['OCCUPIED', 'OCCUPIED', 'AVAILABLE', 'MAINTENANCE']);
    expect(totals).toMatchObject({ beds: 4, occupied: 2, available: 1, maintenance: 1 });
  });
});

describe('calendar dates', () => {
  it('frees a bed on the day a stay ends but holds it on a reservation’s last day', () => {
    const range = { startsOn: '2026-03-01', endsOn: '2026-03-05' };
    expect(stayCovers(range, '2026-03-04')).toBe(true);
    expect(stayCovers(range, '2026-03-05')).toBe(false);
    expect(reservationCovers(range, '2026-03-05')).toBe(true);
    expect(stayCovers({ startsOn: '2026-03-01', endsOn: null }, '2027-01-01')).toBe(true);
  });

  it('uses the facility’s own date', () => {
    const instant = new Date('2026-03-01T20:00:00Z');
    expect(todayIn('Asia/Colombo', instant)).toBe('2026-03-02');
    expect(todayIn('America/New_York', instant)).toBe('2026-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});
