import { RESIDENT_STATUSES } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import { canChangeStatus } from './lifecycle.js';

describe('resident lifecycle', () => {
  it('lets a current resident move between presence states', () => {
    expect(canChangeStatus('ACTIVE', 'HOSPITALIZED')).toBe(true);
    expect(canChangeStatus('HOSPITALIZED', 'ACTIVE')).toBe(true);
  });

  it('keeps admission and discharge to their own workflows', () => {
    for (const status of RESIDENT_STATUSES) {
      expect(canChangeStatus('PENDING_ADMISSION', status)).toBe(false);
      expect(canChangeStatus(status, 'DISCHARGED')).toBe(false);
      expect(canChangeStatus(status, 'PENDING_ADMISSION')).toBe(false);
    }
  });

  it('never revives an ended or archived residency', () => {
    for (const from of ['TRANSFERRED', 'DISCHARGED', 'DECEASED', 'ARCHIVED'] as const) {
      expect(canChangeStatus(from, 'ACTIVE')).toBe(false);
    }
    expect(canChangeStatus('DECEASED', 'ARCHIVED')).toBe(true);
    expect(canChangeStatus('ACTIVE', 'ARCHIVED')).toBe(false);
  });
});
