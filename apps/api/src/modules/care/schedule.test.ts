import { describe, expect, it } from 'vitest';
import { count, emptyRow, nowIn, planCovers, presentOn, slotState, weekdayOf } from './schedule.js';

const now = { date: '2026-03-04', minutes: 10 * 60 };
const slot = (time: string, date = now.date) => ({ date, time });

describe('care schedule', () => {
  it('moves a slot from upcoming to due to overdue', () => {
    expect(slotState(slot('12:00'), now)).toBe('UPCOMING');
    expect(slotState(slot('11:00'), now)).toBe('DUE');
    expect(slotState(slot('08:00'), now)).toBe('DUE');
    expect(slotState(slot('07:59'), now)).toBe('OVERDUE');
    expect(slotState(slot('23:00', '2026-03-03'), now)).toBe('OVERDUE');
    expect(slotState(slot('00:00', '2026-03-05'), now)).toBe('UPCOMING');
    expect(slotState({ ...slot('07:00'), outcome: 'REFUSED' }, now)).toBe('REFUSED');
  });

  it('applies a plan from its first day until the day its successor starts', () => {
    const plan = { activatedOn: '2026-03-01', endedOn: '2026-03-10' };
    expect(planCovers(plan, '2026-03-01')).toBe(true);
    expect(planCovers(plan, '2026-03-10')).toBe(false);
    expect(planCovers({ activatedOn: null, endedOn: null }, '2026-03-01')).toBe(false);
  });

  it('expects care only while the resident is at the facility', () => {
    const at = (toStatus: string, effectiveOn: string, order: number) => ({
      toStatus,
      effectiveOn,
      createdAt: new Date(order),
    });
    const history = [
      at('PENDING_ADMISSION', '2026-01-01', 1),
      at('ACTIVE', '2026-01-05', 2),
      at('HOSPITALIZED', '2026-02-01', 3),
      at('ACTIVE', '2026-02-08', 4),
    ];
    expect(presentOn(history, '2026-01-04')).toBe(false);
    expect(presentOn(history, '2026-01-05')).toBe(true);
    expect(presentOn(history, '2026-02-03')).toBe(false);
    expect(presentOn(history, '2026-02-08')).toBe(true);
  });

  it('reads the facility’s clock and calendar', () => {
    expect(nowIn('Asia/Colombo', new Date('2026-03-01T20:00:00Z'))).toEqual({
      date: '2026-03-02',
      minutes: 90,
    });
    expect(weekdayOf('2026-03-02')).toBe(1);
    expect(weekdayOf('2026-03-08')).toBe(7);
  });

  it('counts every slot once', () => {
    const row = emptyRow();
    for (const outcome of ['DONE', 'REFUSED', null, 'DONE'] as const) count(row, outcome);
    expect(row).toMatchObject({ scheduled: 4, done: 2, refused: 1, unrecorded: 1 });
  });
});
