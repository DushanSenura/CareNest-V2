import { roundAt, roundRecordSchema, type SupportAnswers } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import {
  type RoundInput,
  roundItems,
  roundMinute,
  roundProgress,
  type RoundRecordRow,
  ruleOf,
} from './rounds-rules.js';

const answer = (options: string[] = [], level = 'NOT_ASSESSED') => ({
  options,
  level: level as 'NOT_ASSESSED',
  detail: '',
  service: '',
});
const PERIODS = [
  { round: 'MORNING', from: '06:00', to: '11:59' },
  { round: 'AFTERNOON', from: '12:00', to: '16:59' },
  { round: 'EVENING', from: '17:00', to: '20:59' },
  { round: 'NIGHT', from: '21:00', to: '05:59' },
] as const;
const NIGHT = { from: '21:00', to: '05:59' };

const input = (extra: Partial<RoundInput> = {}): RoundInput => ({
  period: { from: '12:00', to: '16:59' },
  weekday: 1,
  nowMinutes: 12 * 60,
  support: null,
  schedules: [],
  records: [],
  carePlan: [],
  diet: null,
  ...extra,
});
const record = (activity: string, status: string): RoundRecordRow => ({
  id: activity,
  activity,
  status,
  assistance: null,
  service: null,
  data: {},
  note: null,
  time: '13:00',
  by: 'A Carer',
  recordedAt: '2026-12-02T13:00:00Z',
});
const keys = (round: string, extra: Partial<RoundInput> = {}) =>
  roundItems(round, input(extra)).map((item) => item.key);

describe('round times', () => {
  it('finds the round of a clock time, and the day a night round began', () => {
    const at = (clock: string) => roundAt([...PERIODS], '2026-12-02', clock, '2026-12-01');
    expect(at('06:00')).toEqual({ round: 'MORNING', date: '2026-12-02' });
    expect(at('16:59')).toEqual({ round: 'AFTERNOON', date: '2026-12-02' });
    expect(at('22:30')).toEqual({ round: 'NIGHT', date: '2026-12-02' });
    expect(at('02:15')).toEqual({ round: 'NIGHT', date: '2026-12-01' });
    expect(at('05:59')).toEqual({ round: 'NIGHT', date: '2026-12-01' });
  });

  it('counts the night past midnight', () => {
    expect(roundMinute('23:00', NIGHT)).toBeLessThan(roundMinute('01:00', NIGHT));
    expect(roundMinute('01:00', NIGHT)).toBe(25 * 60);
  });
});

describe('what a round shows', () => {
  it('shows only what is relevant, and always the handover', () => {
    expect(keys('AFTERNOON')).toEqual(
      expect.arrayContaining(['LUNCH', 'TOILETING_PM', 'HANDOVER_PM']),
    );
    expect(keys('AFTERNOON')).not.toContain('REHAB');
    expect(keys('AFTERNOON')).not.toContain('CLINICAL_PM');
    expect(keys('NIGHT', { period: NIGHT })).not.toContain('REPOSITIONING');
  });

  it('follows the support plan', () => {
    const pads = { toileting: answer(['PADS'], 'FULL') } as SupportAnswers;
    expect(keys('NIGHT', { period: NIGHT, support: pads })).toContain('CONTINENCE_NIGHT');
    expect(keys('NIGHT', { period: NIGHT, support: {} as SupportAnswers })).not.toContain(
      'CONTINENCE_NIGHT',
    );
    expect(ruleOf('ORAL_PM', null)).toBe('optional');
  });

  it('adds scheduled activities and hides ones switched off', () => {
    const on = [
      { itemKey: 'REPOSITIONING', enabled: true, required: true, time: '02:00', weekdays: [1] },
    ];
    const items = roundItems('NIGHT', input({ period: NIGHT, schedules: on }));
    expect(items.find((item) => item.key === 'REPOSITIONING')).toMatchObject({
      required: true,
      time: '02:00',
      source: 'Care schedule',
    });
    const other = [{ ...on[0]!, weekdays: [2] }];
    expect(keys('NIGHT', { period: NIGHT, schedules: other })).not.toContain('REPOSITIONING');
    const off = [
      { itemKey: 'LUNCH', enabled: false, required: false, time: '12:30', weekdays: [] },
    ];
    expect(keys('AFTERNOON', { schedules: off })).not.toContain('LUNCH');
  });

  it('keeps what was recorded visible even when it is no longer scheduled', () => {
    const items = roundItems('AFTERNOON', input({ records: [record('REHAB', 'COMPLETED')] }));
    expect(items.find((item) => item.key === 'REHAB')).toMatchObject({
      state: 'COMPLETED',
      source: 'Recorded',
      required: false,
    });
  });

  it('adds care plan activities of the round', () => {
    const items = roundItems(
      'AFTERNOON',
      input({
        carePlan: [
          {
            activityId: 'a1',
            title: 'Turn',
            time: '13:00',
            instruction: 'Gently',
            outcome: 'DONE',
            by: 'B',
            at: 'x',
          },
        ],
      }),
    );
    expect(items.find((item) => item.kind === 'CARE_PLAN')).toMatchObject({
      key: 'plan:a1:13:00',
      state: 'COMPLETED',
      required: true,
    });
  });
});

describe('where an activity stands', () => {
  const lunch = (nowMinutes: number) =>
    roundItems('AFTERNOON', input({ nowMinutes })).find((item) => item.key === 'LUNCH')!.state;

  it('is pending, then overdue, then missed once the round has ended', () => {
    expect(lunch(12 * 60 + 40)).toBe('PENDING');
    expect(lunch(14 * 60)).toBe('OVERDUE');
    expect(lunch(17 * 60)).toBe('MISSED');
  });

  it('uses the latest record, and counts progress of what is required', () => {
    const items = roundItems(
      'AFTERNOON',
      input({
        nowMinutes: 14 * 60,
        records: [record('LUNCH', 'DECLINED'), record('LUNCH', 'COMPLETED')],
      }),
    );
    expect(items.find((item) => item.key === 'LUNCH')).toMatchObject({
      state: 'COMPLETED',
      records: 2,
    });
    const progress = roundProgress(items);
    expect(progress.completed).toBe(1);
    expect(progress.percent).toBe(Math.round((1 / progress.applicable) * 100));
  });
});

describe('recording', () => {
  const base = { round: 'AFTERNOON', activity: 'LUNCH', status: 'COMPLETED', data: {} } as const;

  it('accepts a valid record and refuses an activity of another round', () => {
    expect(roundRecordSchema.safeParse({ ...base, assistance: 'SOME' }).success).toBe(true);
    expect(roundRecordSchema.safeParse({ ...base, activity: 'DINNER' }).success).toBe(false);
    expect(roundRecordSchema.safeParse({ ...base, activity: 'NOPE' }).success).toBe(false);
  });

  it('validates the fields of the activity', () => {
    expect(
      roundRecordSchema.safeParse({ ...base, data: { eaten: 'MOST', fluidMl: 200 } }).success,
    ).toBe(true);
    expect(roundRecordSchema.safeParse({ ...base, data: { eaten: 'EVERYTHING' } }).success).toBe(
      false,
    );
    expect(roundRecordSchema.safeParse({ ...base, data: { unknown: 1 } }).success).toBe(false);
  });

  it('asks for a reason when care was not given, and for no help it did not give', () => {
    expect(roundRecordSchema.safeParse({ ...base, status: 'DECLINED' }).success).toBe(false);
    expect(
      roundRecordSchema.safeParse({ ...base, status: 'DECLINED', note: 'Not hungry' }).success,
    ).toBe(true);
    expect(
      roundRecordSchema.safeParse({ ...base, status: 'DECLINED', note: 'x', assistance: 'FULL' })
        .success,
    ).toBe(false);
  });
});
