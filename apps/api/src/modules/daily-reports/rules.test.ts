import type { DailyEntryView, DailySourceItem } from '@carenest/types';
import { dailyEntrySchema, describeDailyData } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import {
  deadlineOf,
  evaluateChecks,
  hydrationOf,
  type PlannedCheck,
  progressOf,
  shiftOf,
} from './rules.js';

const entry = (extra: Partial<DailyEntryView>): DailyEntryView => ({
  id: 'e',
  category: 'HYDRATION',
  shift: 'MORNING',
  time: '08:00',
  data: { fluid: 'WATER', consumedMl: 200 },
  note: null,
  followUp: null,
  reviewReason: null,
  by: 'Fictional Carer',
  byId: 'u',
  role: 'CAREGIVER',
  recordedAt: '2026-03-01T08:00:00Z',
  correctsId: null,
  replaced: false,
  amendment: false,
  ...extra,
});

describe('the end of a report day', () => {
  it('is the next local midnight, stored as an instant', () => {
    expect(deadlineOf('2026-03-01', 'UTC').toISOString()).toBe('2026-03-02T00:00:00.000Z');
    expect(deadlineOf('2026-03-01', 'Asia/Colombo').toISOString()).toBe('2026-03-01T18:30:00.000Z');
    expect(deadlineOf('2026-12-31', 'Pacific/Auckland').toISOString()).toBe(
      '2026-12-31T11:00:00.000Z',
    );
  });

  it('follows daylight saving, so a day can last 23 or 25 hours', () => {
    const hours = (date: string, before: string) =>
      (deadlineOf(date, 'America/New_York').getTime() -
        deadlineOf(before, 'America/New_York').getTime()) /
      3_600_000;
    // Clocks go forward on 8 March and back on 1 November 2026.
    expect(hours('2026-03-08', '2026-03-07')).toBe(23);
    expect(hours('2026-11-01', '2026-10-31')).toBe(25);
  });

  it('still ends when the clock skips midnight itself', () => {
    // Santiago moves from 00:00 to 01:00 as 6 September 2026 begins.
    const end = deadlineOf('2026-09-05', 'America/Santiago');
    expect(end.toISOString()).toBe('2026-09-06T04:00:00.000Z');
  });
});

describe('shifts', () => {
  it('splits the day by the time observed', () => {
    expect(
      ['00:00', '05:59', '06:00', '11:59', '12:00', '17:00', '20:59', '21:00'].map(shiftOf),
    ).toEqual(['NIGHT', 'NIGHT', 'MORNING', 'MORNING', 'AFTERNOON', 'EVENING', 'EVENING', 'NIGHT']);
  });
});

describe('checks and progress', () => {
  const planned: PlannedCheck[] = [
    { key: 'schedule:a', category: 'HYDRATION', title: 'Morning drink', time: '08:00' },
    { key: 'schedule:b', category: 'HYDRATION', title: 'Evening drink', time: '18:00' },
    { key: 'care:c:09:00', category: 'MOBILITY', title: 'Walk', time: '09:00' },
    {
      key: 'care:d:10:00',
      category: 'PERSONAL_CARE',
      title: 'Wash',
      time: '10:00',
      recorded: 'DECLINED',
    },
  ];
  const run = (
    at: string,
    final: boolean,
    extra: Partial<Parameters<typeof evaluateChecks>[0]> = {},
  ) =>
    evaluateChecks({
      planned,
      marks: [],
      entries: [entry({})],
      sources: [],
      date: '2026-03-01',
      timezone: 'UTC',
      at: new Date(at),
      final,
      ...extra,
    });
  const states = (checks: ReturnType<typeof run>) =>
    Object.fromEntries(checks.map((check) => [check.key, check.state]));

  it('is overdue only after the grace period', () => {
    expect(states(run('2026-03-01T11:00:00Z', false))).toEqual({
      'schedule:a': 'COMPLETED',
      'schedule:b': 'PENDING',
      'care:c:09:00': 'PENDING',
      'care:d:10:00': 'DECLINED',
    });
    expect(states(run('2026-03-01T11:01:00Z', false))['care:c:09:00']).toBe('OVERDUE');
  });

  it('marks as missed only what was expected and has nothing to show', () => {
    expect(states(run('2026-03-02T00:00:00Z', true))).toEqual({
      'schedule:a': 'COMPLETED',
      'schedule:b': 'MISSED',
      'care:c:09:00': 'MISSED',
      'care:d:10:00': 'DECLINED',
    });
  });

  it('does not count a replaced entry, and lets the latest mark decide', () => {
    const checks = run('2026-03-01T12:00:00Z', false, {
      entries: [entry({ replaced: true })],
      marks: [
        { checkKey: 'care:c:09:00', status: 'DECLINED', reason: 'First' },
        { checkKey: 'care:c:09:00', status: 'NOT_APPLICABLE', reason: 'In hospital' },
      ],
    });
    expect(states(checks)['schedule:a']).toBe('OVERDUE');
    expect(states(checks)['care:c:09:00']).toBe('NOT_APPLICABLE');
  });

  it('leaves what does not apply out of the percentage', () => {
    const progress = progressOf(
      run('2026-03-02T00:00:00Z', true, {
        marks: [{ checkKey: 'care:c:09:00', status: 'NOT_APPLICABLE', reason: 'Bed rest' }],
      }),
    );
    expect(progress).toMatchObject({ applicable: 3, completed: 1, notApplicable: 1, percent: 33 });
    expect(progressOf([]).percent).toBeNull();
  });
});

describe('hydration', () => {
  const meal = { category: 'NUTRITION', shift: 'AFTERNOON', fluidMl: 250 } as DailySourceItem;

  it('adds entries and records, without refused or replaced drinks', () => {
    const result = hydrationOf(
      [
        entry({}),
        entry({ replaced: true }),
        entry({ data: { fluid: 'TEA', consumedMl: 100, refused: true } }),
      ],
      [meal],
      900,
    );
    expect(result).toMatchObject({ totalMl: 450, targetMl: 900, percent: 50 });
    expect(result.byShift).toMatchObject({ MORNING: 200, AFTERNOON: 250 });
  });

  it('shows no progress without an individual target', () => {
    expect(hydrationOf([entry({})], [], null).percent).toBeNull();
  });
});

describe('what may be entered', () => {
  const parse = (category: string, data: object) =>
    dailyEntrySchema.safeParse({ category, time: '09:00', data }).success;

  it('needs symptoms or an explicit statement of none, never both', () => {
    expect(parse('SYMPTOMS', {})).toBe(false);
    expect(parse('SYMPTOMS', { noneReported: true })).toBe(true);
    expect(parse('SYMPTOMS', { symptoms: ['COUGH'] })).toBe(true);
    expect(parse('SYMPTOMS', { noneReported: true, symptoms: ['COUGH'] })).toBe(false);
  });

  it('needs a stool type for a bowel movement and refuses unknown fields', () => {
    expect(parse('ELIMINATION', { kind: 'URINE' })).toBe(true);
    expect(parse('ELIMINATION', { kind: 'BOWEL' })).toBe(false);
    expect(parse('ELIMINATION', { kind: 'BOWEL', bristol: '4' })).toBe(true);
    expect(parse('HYDRATION', { fluid: 'WATER', consumedMl: 100, dose: 2 })).toBe(false);
  });

  it('describes an observation in words', () => {
    expect(describeDailyData('HYDRATION', { fluid: 'WATER', consumedMl: 200 })).toBe(
      'Drink: Water · Amount taken (ml): 200',
    );
    expect(describeDailyData('SYMPTOMS', { noneReported: true })).toBe('No symptoms reported');
  });
});
