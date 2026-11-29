'use client';

import type { ApplicationStatus, EnquiryStatus, Named, ResidentStatus } from '@carenest/types';
import { Badge, SelectField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export type PlaceOption = Named & { branches: Named[] };

/** Facilities and branches the current role works in. */
export function usePlaces(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['operations', 'places'],
    queryFn: ({ signal }) => getData<PlaceOption[]>('/operations/places', signal),
  });
}

export const choices = (values: readonly string[]) =>
  values.map((value) => ({ value, label: humanise(value) }));

/** Facility and branch selects, plus their starting values for the current scope. */
export function usePlaceFields() {
  const { user } = useUser();
  const places = usePlaces();
  const facilities = places.data ?? [];
  const own = user.context.facility?.id ?? user.assignment.facility?.id;
  const ownBranch = user.context.branch?.id ?? user.assignment.branch?.id;
  const fields: FieldConfig[] = [
    {
      name: 'facilityId',
      label: 'Facility',
      type: 'select',
      placeholder: 'Choose a facility',
      options: facilities.map((facility) => ({ value: facility.id, label: facility.name })),
      resets: ['branchId'],
    },
    {
      name: 'branchId',
      label: 'Branch',
      type: 'select',
      placeholder: ownBranch ? 'Choose your branch' : 'No particular branch',
      options: (values) =>
        (facilities.find((f) => f.id === values.facilityId)?.branches ?? []).map((branch) => ({
          value: branch.id,
          label: branch.name,
        })),
    },
  ];
  const defaults = {
    facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
    branchId: ownBranch ?? null,
  };
  return { fields, defaults, ready: places.isSuccess };
}

export function FilterSelect({
  label,
  value,
  onChange,
  all,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  all: string;
  options: { value: string; label: string }[];
}) {
  return (
    <SelectField
      label={label}
      className="sm:w-52 [&_label]:sr-only"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{all}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </SelectField>
  );
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger';

const RESIDENT_TONES: Record<ResidentStatus, Tone> = {
  PENDING_ADMISSION: 'warning',
  ACTIVE: 'success',
  TEMPORARILY_ABSENT: 'warning',
  HOSPITALIZED: 'warning',
  TRANSFERRED: 'neutral',
  DISCHARGED: 'neutral',
  DECEASED: 'neutral',
  ARCHIVED: 'neutral',
};
const APPLICATION_TONES: Record<ApplicationStatus, Tone> = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  ASSESSED: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
  ADMITTED: 'success',
};
const ENQUIRY_TONES: Record<EnquiryStatus, Tone> = {
  OPEN: 'warning',
  FOLLOW_UP: 'warning',
  CONVERTED: 'success',
  CLOSED: 'neutral',
};

export const ResidentBadge = ({ status }: { status: ResidentStatus }) => (
  <Badge tone={RESIDENT_TONES[status]}>{humanise(status)}</Badge>
);
export const ApplicationBadge = ({ status }: { status: ApplicationStatus }) => (
  <Badge tone={APPLICATION_TONES[status]}>{humanise(status)}</Badge>
);
export const EnquiryBadge = ({ status }: { status: EnquiryStatus }) => (
  <Badge tone={ENQUIRY_TONES[status]}>{humanise(status)}</Badge>
);

export const placeName = (item: { facility: Named; branch: Named | null }) =>
  [item.facility.name, item.branch?.name].filter(Boolean).join(' · ');

/** Calendar dates have no time zone; show them as written. */
export const formatDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

/** Labelled facts. Empty values are stated rather than hidden. */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words whitespace-pre-line">{value || 'Not recorded'}</dd>
        </div>
      ))}
    </dl>
  );
}
