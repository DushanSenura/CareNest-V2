import type { ResidentStatus } from '@carenest/types';

/**
 * Status changes made directly. Admission (from pending) and discharge have their own workflows,
 * so they do not appear here.
 */
const TRANSITIONS: Record<ResidentStatus, readonly ResidentStatus[]> = {
  PENDING_ADMISSION: [],
  ACTIVE: ['TEMPORARILY_ABSENT', 'HOSPITALIZED', 'TRANSFERRED', 'DECEASED'],
  TEMPORARILY_ABSENT: ['ACTIVE', 'HOSPITALIZED', 'TRANSFERRED', 'DECEASED'],
  HOSPITALIZED: ['ACTIVE', 'TEMPORARILY_ABSENT', 'TRANSFERRED', 'DECEASED'],
  TRANSFERRED: ['ARCHIVED'],
  DISCHARGED: ['ARCHIVED'],
  DECEASED: ['ARCHIVED'],
  ARCHIVED: [],
};

export const canChangeStatus = (from: ResidentStatus, to: ResidentStatus) =>
  TRANSITIONS[from].includes(to);
