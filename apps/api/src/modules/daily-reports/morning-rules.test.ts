import type { DailyEntryView } from '@carenest/types';
import { dailyEntrySchema, type SupportAnswers } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW,
  type MorningInput,
  morningItems,
  morningProgress,
  ruleOf,
} from './morning-rules.js';
import { mealGroupOf } from './morning-data.js';

const answer = (options: string[] = [], level = 'NOT_ASSESSED') => ({
  options,
  level: level as 'NOT_ASSESSED',
  detail: '',
  service: '',
});

const input = (extra: Partial<MorningInput> = {}): MorningInput => ({
  window: DEFAULT_WINDOW,
  weekday: 1,
  nowMinutes: 7 * 60,
  final: false,
  support: null,
  schedules: [],
  entries: [],
  carePlan: [],
  meals: [],
  vitals: [],
  medications: [],
  therapy: [],
  ...extra,
});

let count = 0;
const entry = (
  category: string,
  data: Record<string, unknown>,
  extra: Partial<DailyEntryView> = {},
): DailyEntryView => ({
  id: String(++count),
  category,
  shift: 'MORNING',
  time: '07:30',
  data,
  note: null,
  followUp: null,
  reviewReason: null,
  by: 'Carer',
  byId: 'carer',
  role: 'CAREGIVER',
  recordedAt: `2026-12-01T07:${String(30 + (count % 29)).padStart(2, '0')}:00.000Z`,
  correctsId: null,
  replaced: false,
  amendment: false,
  ...extra,
});

const find = (value: MorningInput, key: string) =>
  morningItems(value).find((item) => item.key === key);

describe('what the support plan asks for', () => {
  it('shows denture care only to those with dentures', () => {
    const dentures: SupportAnswers = { oral: answer(['DENTURES']) };
    expect(ruleOf('DENTURE_CLEAN', dentures)).toBe('required');
    expect(ruleOf('TEETH', dentures)).toBe('hidden');
    expect(ruleOf('DENTURE_CLEAN', { oral: answer(['NATURAL_TEETH']) })).toBe('hidden');
    expect(ruleOf('TEETH', { oral: answer(['PARTIAL_DENTURES']) })).toBe('required');
    expect(ruleOf('TEETH', { oral: answer(['NO_NATURAL_TEETH']) })).toBe('hidden');
    // Nothing is assumed away when the plan says nothing.
    expect(ruleOf('TEETH', null)).toBe('required');
  });

  it('shows sensory aids, catheter care and creams only where the plan names them', () => {
    expect(ruleOf('HEARING_AID', null)).toBe('hidden');
    expect(ruleOf('HEARING_AID', { communication: answer(['HEARING_AID']) })).toBe('required');
    expect(ruleOf('CATHETER_CARE', { toileting: answer(['PADS']) })).toBe('hidden');
    expect(ruleOf('CATHETER_CARE', { toileting: answer(['CATHETER']) })).toBe('required');
    expect(ruleOf('MOISTURISER', { 'skin-eye': answer(['EMOLLIENTS']) })).toBe('required');
    expect(ruleOf('BED_CHAIR', { transfers: answer([], 'FULL') })).toBe('required');
    expect(ruleOf('BED_CHAIR', { transfers: answer([], 'INDEPENDENT') })).toBe('optional');
  });

  it('shows hair washing only on a scheduled day, a resident’s own setting first', () => {
    expect(find(input(), 'HAIR_WASH')).toBeUndefined();
    const setting = {
      itemKey: 'HAIR_WASH',
      own: false,
      enabled: true,
      required: true,
      time: '08:00',
      weekdays: [1],
    };
    expect(find(input({ schedules: [setting] }), 'HAIR_WASH')).toMatchObject({
      required: true,
      time: '08:00',
    });
    expect(find(input({ weekday: 2, schedules: [setting] }), 'HAIR_WASH')).toBeUndefined();
    const own = { ...setting, own: true, enabled: false };
    expect(find(input({ schedules: [setting, own] }), 'HAIR_WASH')).toBeUndefined();
  });

  it('keeps care that was given although it was not asked for', () => {
    const given = entry('MORNING', {
      activity: 'SHAVING',
      status: 'COMPLETED',
      assistance: 'SOME',
    });
    expect(find(input({ entries: [given] }), 'SHAVING')).toMatchObject({
      required: false,
      state: 'COMPLETED',
    });
  });
});

describe('where the morning stands', () => {
  it('marks nothing missed before it is due, and only required care at the end', () => {
    expect(find(input(), 'FACE_WASH')?.state).toBe('PENDING');
    expect(find(input({ nowMinutes: 13 * 60 }), 'FACE_WASH')?.state).toBe('OVERDUE');
    expect(find(input({ final: true }), 'FACE_WASH')?.state).toBe('MISSED');
    expect(find(input({ final: true }), 'MOUTH_RINSE')?.state).toBe('PENDING');
  });

  it('counts only required activities, and not declined ones as done', () => {
    const items = morningItems(
      input({
        entries: [
          entry('MORNING', { activity: 'FACE_WASH', status: 'COMPLETED', assistance: 'FULL' }),
          entry('MORNING', { activity: 'HAND_WASH', status: 'DECLINED' }),
          entry('MORNING', { activity: 'GROOMING', status: 'NOT_APPLICABLE' }),
        ],
      }),
    );
    const required = items.filter((item) => item.required).length;
    expect(morningProgress(items)).toMatchObject({
      applicable: required - 1,
      completed: 1,
      declined: 1,
    });
  });

  it('keeps a concern visible and ignores a replaced entry', () => {
    const unsafe = entry('MORNING', { activity: 'FLOOR', safety: 'UNSAFE', issue: 'Wet' });
    expect(find(input({ entries: [unsafe] }), 'FLOOR')?.state).toBe('REQUIRES_REVIEW');
    const replaced = { ...unsafe, replaced: true };
    const fine = entry('MORNING', { activity: 'FLOOR', safety: 'SATISFACTORY' });
    expect(find(input({ entries: [replaced, fine] }), 'FLOOR')?.state).toBe('COMPLETED');
  });

  it('never reads a missing bowel observation as not opened', () => {
    expect(find(input(), 'BOWEL')).toMatchObject({ state: 'PENDING', detail: null });
    const urine = entry('ELIMINATION', { kind: 'URINE' });
    expect(find(input({ entries: [urine] }), 'BOWEL')?.state).toBe('PENDING');
    const afternoon = entry('ELIMINATION', { kind: 'BOWEL', bristol: '4' }, { time: '14:00' });
    expect(find(input({ entries: [afternoon] }), 'BOWEL')?.state).toBe('PENDING');
    const none = entry('ELIMINATION', { kind: 'BOWEL', bowelStatus: 'BNO' });
    expect(find(input({ entries: [none] }), 'BOWEL')?.state).toBe('COMPLETED');
  });

  it('takes breakfast from the intake record', () => {
    const refused = entry('NUTRITION', { meal: 'BREAKFAST', intake: 'REFUSED' });
    expect(find(input({ entries: [refused] }), 'BREAKFAST')?.state).toBe('DECLINED');
    const eaten = entry('NUTRITION', { meal: 'BREAKFAST', intake: '75' });
    expect(find(input({ entries: [eaten] }), 'BREAKFAST')?.state).toBe('COMPLETED');
  });

  it('answers a health check only with a measurement taken near its time', () => {
    const check = {
      itemKey: 'health:bloodPressure',
      own: true,
      enabled: true,
      required: true,
      time: '09:00',
      weekdays: [1],
    };
    const at = (time: string, measures: string[]) =>
      find(
        input({
          schedules: [check],
          vitals: [{ id: '1', time, measures, by: 'Nurse', at: null }],
        }),
        'health:bloodPressure:09:00',
      )?.state;
    expect(at('09:30', ['bloodPressure'])).toBe('COMPLETED');
    expect(at('06:30', ['bloodPressure'])).toBe('PENDING');
    expect(at('09:00', ['weight'])).toBe('PENDING');
  });

  it('follows the medication record and never completes a dose by itself', () => {
    const dose = {
      id: 'p',
      title: 'Medicine',
      time: '08:00',
      treatment: false,
      by: null,
      at: null,
    };
    const state = (outcome: 'ADMINISTERED' | 'REFUSED' | null) =>
      find(input({ medications: [{ ...dose, outcome }] }), 'dose:p:08:00')?.state;
    expect(state(null)).toBe('PENDING');
    expect(state('ADMINISTERED')).toBe('COMPLETED');
    expect(state('REFUSED')).toBe('DECLINED');
  });

  it('groups medicines by what their instructions say', () => {
    expect(mealGroupOf('Take before breakfast')).toBe('BEFORE_BREAKFAST');
    expect(mealGroupOf('With food')).toBe('WITH_BREAKFAST');
    expect(mealGroupOf('After meals')).toBe('AFTER_BREAKFAST');
    expect(mealGroupOf(null)).toBe('OTHER');
  });
});

describe('what may be saved', () => {
  const save = (data: Record<string, unknown>) =>
    dailyEntrySchema.safeParse({ category: 'MORNING', time: '07:00', data }).success;

  it('needs the details before an activity counts as completed', () => {
    expect(save({ activity: 'FACE_WASH', status: 'COMPLETED' })).toBe(false);
    expect(save({ activity: 'FACE_WASH', status: 'COMPLETED', assistance: 'DECLINED' })).toBe(
      false,
    );
    expect(save({ activity: 'FACE_WASH', status: 'COMPLETED', assistance: 'SOME' })).toBe(true);
    expect(save({ activity: 'FACE_WASH', status: 'DECLINED' })).toBe(true);
    expect(save({ activity: 'WAKE_UP', comfort: 'COMFORTABLE' })).toBe(false);
    expect(save({ activity: 'FLOOR', safety: 'UNSAFE' })).toBe(false);
    expect(save({ activity: 'SKIN_INSPECTION', skin: ['BRUISING'] })).toBe(false);
  });

  it('refuses unknown activities and fields of another activity', () => {
    expect(save({ activity: 'NOTHING' })).toBe(false);
    expect(save({ activity: 'FLOOR', safety: 'SATISFACTORY', device: 'AVAILABLE' })).toBe(false);
  });

  it('records BNO without a stool type, and refuses a type with it', () => {
    const bowel = (data: object) =>
      dailyEntrySchema.safeParse({ category: 'ELIMINATION', time: '07:00', data }).success;
    expect(bowel({ kind: 'BOWEL', bowelStatus: 'BNO' })).toBe(true);
    expect(bowel({ kind: 'BOWEL', bowelStatus: 'BO' })).toBe(false);
    expect(bowel({ kind: 'BOWEL', bowelStatus: 'BNO', bristol: '4' })).toBe(false);
    expect(bowel({ kind: 'BOWEL' })).toBe(false);
  });
});
