'use client';

import type { AllergyWarning, CareResident, Named } from '@carenest/types';
import { Badge } from '@carenest/ui';
import type { Permission } from '@carenest/permissions';
import { CLINICAL_KINDS, type ClinicalKind } from '@carenest/validation';
import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useCareResidents } from '@/features/care/shared';
import { humanise } from '@/lib/format';

/** Mirrors the server's rules for which records a role sees and writes; the server decides. */
export const KIND_ACCESS: Record<ClinicalKind, { read: Permission; write: Permission[] }> = {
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

export const CLINICAL_READ = [...new Set(CLINICAL_KINDS.map((kind) => KIND_ACCESS[kind].read))];

export function useKinds() {
  const { can } = useUser();
  const readable = CLINICAL_KINDS.filter((kind) => can(KIND_ACCESS[kind].read));
  return {
    readable,
    writable: readable.filter((kind) => KIND_ACCESS[kind].write.some(can)),
  };
}

export interface ResidentRef {
  id: string;
  name: string;
  /** False once the residency has ended, so nothing new can be added. */
  open?: boolean;
}

/** Residents someone can still write about, for a dialog's resident field. */
export function useResidentField(fixed?: string, onlyAdmitted = false) {
  const residents = useCareResidents(!fixed);
  const options = (residents.data ?? [])
    .filter((person: CareResident) => !onlyAdmitted || person.status !== 'PENDING_ADMISSION')
    .map((person) => ({ value: person.id, label: `${person.name} · ${person.reference}` }));
  const field: FieldConfig[] = fixed
    ? []
    : [
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Choose a resident',
          options,
        },
      ];
  return {
    field,
    defaults: { residentId: fixed ?? null },
    ready: !!fixed || residents.isSuccess,
  };
}

export function ResidentLink({ resident }: { resident: Named }) {
  const { can, href } = useUser();
  if (!can('residents.read')) return <span className="font-medium">{resident.name}</span>;
  return (
    <Link
      href={`${href('residents')}/${resident.id}`}
      className="inline-flex min-h-6 items-center font-medium text-primary underline"
    >
      {resident.name}
    </Link>
  );
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger';

const TONES: Record<string, Tone> = {
  OPEN: 'danger',
  ACKNOWLEDGED: 'warning',
  RESOLVED: 'success',
  REQUESTED: 'warning',
  SAMPLE_COLLECTED: 'warning',
  RESULTED: 'warning',
  REVIEWED: 'success',
  CANCELLED: 'neutral',
  PROPOSED: 'warning',
  APPROVED: 'success',
  RETIRED: 'neutral',
  DRAFT: 'neutral',
  ACTIVE: 'success',
  COMPLETED: 'neutral',
  DISCONTINUED: 'neutral',
  SCHEDULED: 'warning',
  ATTENDED: 'success',
  DECLINED: 'neutral',
  MISSED: 'danger',
  REPORTED: 'danger',
  UNDER_REVIEW: 'warning',
  LOW: 'neutral',
  MODERATE: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
  ROUTINE: 'neutral',
  URGENT: 'warning',
  EMERGENCY: 'danger',
  ALERT: 'warning',
  RESPONDING: 'warning',
  FALSE_ALARM: 'neutral',
  ADMINISTERED: 'success',
  REFUSED: 'warning',
  WITHHELD: 'warning',
  UPCOMING: 'neutral',
  DUE: 'warning',
  OVERDUE: 'danger',
  ON_HOLD: 'warning',
  SUPERSEDED: 'neutral',
  FULFILLED: 'success',
  OK: 'success',
  EXPIRING: 'warning',
  EXPIRED: 'danger',
  SUBMITTED: 'warning',
  REJECTED: 'danger',
  ORDERED: 'success',
  PARTIALLY_RECEIVED: 'warning',
  RECEIVED: 'success',
  CLOSED: 'neutral',
  POSTED: 'success',
  IN_PROGRESS: 'warning',
  VERIFIED: 'success',
  ACCEPTED: 'warning',
  DONE: 'success',
  NORMAL: 'neutral',
  PART_PAID: 'warning',
  PAID: 'success',
  VOID: 'neutral',
  RECORDED: 'warning',
  OUT_OF_ORDER: 'danger',
  POOR: 'warning',
  FAIR: 'warning',
  PUBLISHED: 'success',
  WITHDRAWN: 'neutral',
  REVOKED: 'neutral',
  GRANTED: 'success',
  CURRENT: 'success',
  CHECKED_IN: 'success',
  CHECKED_OUT: 'neutral',
  PENDING: 'warning',
  KEEP: 'success',
  REVOKE: 'neutral',
  SUCCEEDED: 'success',
  RUNNING: 'warning',
  FAILED: 'danger',
  FAILURE: 'danger',
  DENIED: 'danger',
};

/** A state in words; the colour only repeats it. */
export const State = ({ value, label }: { value: string; label?: string }) => (
  <Badge tone={TONES[value] ?? 'neutral'}>{label ?? humanise(value)}</Badge>
);

/** Shown wherever care is about to be given. Silence must never read as "no allergies". */
export function AllergyNotice({ warning }: { warning: AllergyWarning }) {
  if (warning.state === 'NOT_RECORDED') {
    return <p className="text-xs text-muted-foreground">Allergies: not recorded.</p>;
  }
  if (warning.state === 'NONE_KNOWN') {
    return <p className="text-xs text-muted-foreground">Allergies: none known.</p>;
  }
  return (
    <p className="flex items-start gap-1.5 rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-sm font-medium text-danger">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        Allergies:{' '}
        {warning.items
          .map((item) => `${item.substance} (${humanise(item.severity).toLowerCase()})`)
          .join(', ')}
      </span>
    </p>
  );
}

/** The value a `datetime-local` field shows for now. */
export const localNow = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** A `datetime-local` value, read in the browser's time zone. */
export const toInstant = (local: string) => new Date(local).toISOString();
