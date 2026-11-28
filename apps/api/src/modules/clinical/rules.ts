/** Who may read, write and correct each kind of clinical record. */
import type { Permission } from '@carenest/permissions';
import { CLINICAL_KINDS, type ClinicalKind, RECORD_KINDS } from '@carenest/validation';
import type { Principal } from '../../common/security/principal.js';

interface Rule {
  read: Permission;
  write: Permission[];
}

export const KIND_RULES: Record<ClinicalKind, Rule> = {
  MEDICAL_HISTORY: { read: 'medical_history.read', write: ['medical_history.manage'] },
  DIAGNOSIS: { read: 'diagnoses.read', write: ['diagnoses.manage'] },
  TREATMENT_PLAN: { read: 'treatment_plans.read', write: ['treatment_plans.manage'] },
  CLINICAL_NOTE: { read: 'clinical_notes.read', write: ['clinical_notes.create'] },
  NURSING_NOTE: { read: 'clinical_notes.read', write: ['clinical_notes.create'] },
  CONSULTATION: { read: 'clinical_notes.read', write: ['medical_history.manage'] },
  REFERRAL: { read: 'medical_history.read', write: ['medical_history.manage'] },
  DAILY_HEALTH: { read: 'health_reports.read', write: ['health_reports.create'] },
  REHAB_ASSESSMENT: { read: 'rehabilitation.read', write: ['rehabilitation.manage'] },
  REHAB_REFERRAL: {
    read: 'rehabilitation.read',
    write: ['rehabilitation.manage', 'medical_history.manage'],
  },
};

export const readableKinds = (actor: Principal) =>
  CLINICAL_KINDS.filter((kind) => actor.permissions.has(KIND_RULES[kind].read));

export const mayWrite = (actor: Principal, kind: ClinicalKind) =>
  actor.permissions.has(KIND_RULES[kind].read) &&
  KIND_RULES[kind].write.some((permission) => actor.permissions.has(permission));

/** What the caller may do with a record in its current state. */
export function recordAbilities(
  actor: Principal,
  record: {
    kind: ClinicalKind;
    authorId: string;
    signedAt: Date | null;
    reviewRequested: boolean;
    reviewedAt: Date | null;
  },
) {
  const writes = mayWrite(actor, record.kind);
  const own = record.authorId === actor.userId;
  const signed = !!record.signedAt;
  return {
    // A draft belongs to its author alone.
    edit: !signed && own && writes,
    sign: !signed && own && writes,
    amend: signed && writes && (RECORD_KINDS[record.kind].amendedBy === 'writers' || own),
    // A second pair of eyes: never the author's own.
    review:
      signed &&
      !own &&
      record.reviewRequested &&
      !record.reviewedAt &&
      actor.permissions.has('medical_history.manage'),
  };
}
