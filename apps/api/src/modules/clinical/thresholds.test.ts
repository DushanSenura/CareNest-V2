import { describe, expect, it } from 'vitest';
import { evaluate, type Limit, measureOf } from './thresholds.js';

const limit = (extra: Partial<Limit>): Limit => ({
  residentId: null,
  measure: 'HEART_RATE',
  severity: 'ALERT',
  low: 50,
  high: 100,
  ...extra,
});

describe('vital limits', () => {
  it('check nothing when no limit was approved', () => {
    expect(evaluate({ heartRate: 190 }, [])).toEqual({ flags: [], checked: false });
  });

  it('treat the limits themselves as inside the range', () => {
    expect(evaluate({ heartRate: 100 }, [limit({})])).toEqual({ flags: [], checked: true });
    expect(evaluate({ heartRate: 101 }, [limit({})]).flags).toHaveLength(1);
    expect(evaluate({ heartRate: 49 }, [limit({})]).flags).toHaveLength(1);
  });

  it('report only the most severe breach of a measure', () => {
    const limits = [limit({}), limit({ severity: 'URGENT', low: 40, high: 130 })];
    expect(evaluate({ heartRate: 140 }, limits).flags.map((f) => f.severity)).toEqual(['URGENT']);
    expect(evaluate({ heartRate: 110 }, limits).flags.map((f) => f.severity)).toEqual(['ALERT']);
  });

  it('prefer the resident’s own limit', () => {
    const limits = [limit({}), limit({ residentId: 'r', low: null, high: 120 })];
    expect(evaluate({ heartRate: 110 }, limits).flags).toEqual([]);
    expect(evaluate({ heartRate: 40 }, limits).flags).toEqual([]);
  });

  it('match every measurement to its limit name', () => {
    expect(measureOf('oxygenSaturation')).toBe('OXYGEN_SATURATION');
    const flags = evaluate({ temperature: 39.2, pain: null }, [
      limit({ measure: 'TEMPERATURE', low: null, high: 38 }),
    ]).flags;
    expect(flags).toEqual([
      { measure: 'TEMPERATURE', severity: 'ALERT', value: 39.2, low: null, high: 38 },
    ]);
  });
});
