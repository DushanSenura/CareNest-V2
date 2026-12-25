import { registrationGaps } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import {
  bowelCounts,
  entryMealPercent,
  type MealEvent,
  mealShares,
  roundFluidOf,
  roundMealPercent,
  supersededRounds,
} from './intake.js';
import { hydrationOf } from './rules.js';

const meal = (extra: Partial<MealEvent>): MealEvent => ({
  date: '2026-12-02',
  meal: 'LUNCH',
  source: 'STAFF',
  percent: 100,
  at: 1,
  ...extra,
});

const round = (id: string, activityKey: string, minute: number, day = '2026-12-02') => ({
  id,
  activityKey,
  roundDate: new Date(`${day}T00:00:00Z`),
  recordedAt: new Date(`2026-12-02T10:${String(minute).padStart(2, '0')}:00Z`),
});

describe('care round records that replace one another', () => {
  it('keeps the latest of an activity done once, and every one that repeats', () => {
    const replaced = supersededRounds([
      round('first', 'LUNCH', 1),
      round('second', 'LUNCH', 2),
      round('another-day', 'LUNCH', 1, '2026-12-01'),
      round('drink', 'HYDRATION_NIGHT', 1),
      round('drink-again', 'HYDRATION_NIGHT', 2),
    ]);
    expect([...replaced]).toEqual(['first']);
  });
});

describe('fluid and food', () => {
  it('counts only fluid that was actually entered', () => {
    expect(roundFluidOf({ status: 'COMPLETED', data: { fluidMl: 200 } })).toBe(200);
    expect(roundFluidOf({ status: 'COMPLETED', data: {} })).toBeNull();
    expect(roundFluidOf({ status: 'NOT_APPLICABLE', data: { fluidMl: 200 } })).toBeNull();
  });

  it('adds care round fluid to the shift it was taken in', () => {
    const hydration = hydrationOf([], [], null, [
      { time: '12:30', fluidMl: 200 },
      { time: '23:00', fluidMl: 100 },
      { time: '13:00', fluidMl: null },
    ]);
    expect(hydration.totalMl).toBe(300);
  });

  it('reads a refused meal as none and an unrecorded one as unknown', () => {
    expect(roundMealPercent({ status: 'DECLINED', data: {} })).toBe(0);
    expect(roundMealPercent({ status: 'COMPLETED', data: {} })).toBeNull();
    expect(roundMealPercent({ status: 'COMPLETED', data: { eaten: 'HALF' } })).toBe(50);
    expect(entryMealPercent({ intake: 'REFUSED' })).toBe(0);
    expect(entryMealPercent({})).toBeNull();
  });

  it('counts a meal noted by the kitchen and by a carer once', () => {
    const shares = mealShares([
      meal({ source: 'KITCHEN', percent: 100, at: 5 }),
      meal({ percent: 50, at: 2 }),
      meal({ meal: 'DINNER', source: 'KITCHEN', percent: 100 }),
    ]);
    expect(shares.get('2026-12-02')).toBe(75);
  });

  it('does not merge records that cannot be matched to one meal', () => {
    const shares = mealShares([
      meal({ meal: null, source: 'KITCHEN', percent: 100 }),
      meal({ meal: null, source: 'KITCHEN', percent: 0 }),
    ]);
    expect(shares.get('2026-12-02')).toBe(50);
  });
});

describe('bowel observations', () => {
  it('tells opened, not opened and unknown apart', () => {
    const counts = bowelCounts([
      { date: '2026-12-01', data: { bowelStatus: 'BNO' } },
      { date: '2026-12-02', data: { bowelStatus: 'BO' } },
      { date: '2026-12-02', data: { bowelStatus: 'BNO' } },
      { date: '2026-12-03', data: { bowelStatus: 'UNKNOWN' } },
      { date: '2026-12-03', data: { bowelStatus: 'NOT_OBSERVED' } },
      { date: '2026-12-04', data: { kind: 'URINE' } },
    ]);
    expect([...counts]).toEqual([
      ['2026-12-01', 0],
      ['2026-12-02', 1],
    ]);
  });
});

describe('registration dates that cannot be right', () => {
  const messages = (data: Parameters<typeof registrationGaps>[0]) =>
    registrationGaps(data).map((gap) => gap.message);

  it('holds back a discharge before admission, an early expiry and a future consent', () => {
    const found = messages({
      admission: { requestedStartOn: '2026-12-10', expectedDischargeOn: '2026-12-09' },
      consent: {
        documents: [{ title: 'Passport', issuedOn: '2026-01-02', expiresOn: '2026-01-01' }],
        consents: [{ type: 'CARE', decision: 'GRANTED', givenBy: 'A', effectiveOn: '2999-01-01' }],
      },
    });
    expect(found).toContain('An expected discharge date on or after the admission date');
    expect(found).toContain('Document expiry dates on or after their issue dates');
    expect(found).toContain('Consent dates that are not in the future');
  });

  it('accepts dates in order', () => {
    const found = messages({
      admission: { requestedStartOn: '2026-12-10', expectedDischargeOn: '2026-12-10' },
    });
    expect(found).not.toContain('An expected discharge date on or after the admission date');
  });
});
