import { describe, expect, it } from 'vitest';
import { allergyMatches, asNeededRefusal, type Course, doseState, dosesOn } from './safety.js';

describe('allergy matching', () => {
  const medicine = { name: 'Amoxicillin', ingredients: ['Amoxicillin', 'Penicillin'] };

  it('finds a recorded substance in the name or ingredients, whatever the case', () => {
    expect(allergyMatches(medicine, ['penicillin ', 'Latex'])).toEqual(['penicillin ']);
    expect(allergyMatches(medicine, ['Amoxicillin trihydrate'])).toHaveLength(1);
  });

  it('ignores unrelated and very short entries', () => {
    expect(allergyMatches(medicine, ['Peanuts', 'ox'])).toEqual([]);
  });
});

const course: Course = {
  asNeeded: false,
  times: ['20:00', '08:00'],
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startsOn: '2026-03-02',
  endsOn: '2026-03-10',
  written: { date: '2026-03-02', minutes: 12 * 60 },
  ended: null,
};

describe('scheduled doses', () => {
  it('do not include times already past when the prescription was written', () => {
    expect(dosesOn(course, '2026-03-02')).toEqual(['20:00']);
    expect(dosesOn(course, '2026-03-03')).toEqual(['08:00', '20:00']);
  });

  it('stop after the end date or when the prescription is stopped', () => {
    expect(dosesOn(course, '2026-03-11')).toEqual([]);
    const stopped = { ...course, ended: { date: '2026-03-04', minutes: 9 * 60 } };
    expect(dosesOn(stopped, '2026-03-04')).toEqual(['08:00']);
    expect(dosesOn(stopped, '2026-03-05')).toEqual([]);
  });

  it('follow the chosen weekdays and never schedule as-needed medicine', () => {
    // 3 March 2026 is a Tuesday.
    expect(dosesOn({ ...course, weekdays: [1] }, '2026-03-03')).toEqual([]);
    expect(dosesOn({ ...course, asNeeded: true }, '2026-03-03')).toEqual([]);
  });

  it('become due an hour before and overdue an hour after', () => {
    const state = (minutes: number) =>
      doseState({ date: '2026-03-03', time: '08:00' }, { date: '2026-03-03', minutes });
    expect([state(419), state(420), state(540), state(541)]).toEqual([
      'UPCOMING',
      'DUE',
      'DUE',
      'OVERDUE',
    ]);
  });
});

describe('as-needed limits', () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 2, 3, hour));
  const limits = { maxPerDay: 3, minHoursBetween: 4 };

  it('refuse a dose beyond the daily limit within any 24 hours', () => {
    expect(asNeededRefusal(limits, [at(0), at(6), at(12)], at(18))).toBe('LIMIT');
    expect(asNeededRefusal(limits, [at(0), at(6), at(12)], at(24))).toBeNull();
    // A back-dated entry is judged against doses given after it as well.
    expect(asNeededRefusal(limits, [at(6), at(12), at(18)], at(1))).toBe('LIMIT');
  });

  it('refuse a dose too close to another', () => {
    expect(asNeededRefusal(limits, [at(8)], at(11))).toBe('TOO_SOON');
    expect(asNeededRefusal(limits, [at(8)], at(12))).toBeNull();
    expect(asNeededRefusal({ maxPerDay: 3, minHoursBetween: null }, [at(8)], at(8))).toBeNull();
  });
});
