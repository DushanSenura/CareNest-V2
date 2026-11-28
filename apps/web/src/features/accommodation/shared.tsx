'use client';

import type { BedStatus, CleaningStatus, StayRecord } from '@carenest/types';
import { Badge, cn, SelectField } from '@carenest/ui';
import { BedDouble, CircleCheck, CircleSlash, Clock, type LucideIcon, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useUser } from '@/features/auth/session';
import { formatDay, usePlaces } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

/** Colour is never the only signal: every status has its own icon, word and calendar letter. */
export const BED_LOOK: Record<
  BedStatus,
  { label: string; letter: string; icon: LucideIcon; className: string }
> = {
  AVAILABLE: {
    label: 'Available',
    letter: '·',
    icon: CircleCheck,
    className: 'border-success/40 bg-success/10 text-success',
  },
  OCCUPIED: {
    label: 'Occupied',
    letter: 'O',
    icon: BedDouble,
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  RESERVED: {
    label: 'Reserved',
    letter: 'R',
    icon: Clock,
    className: 'border-warning/40 bg-warning/10 text-warning',
  },
  MAINTENANCE: {
    label: 'Under maintenance',
    letter: 'M',
    icon: Wrench,
    className: 'border-danger/40 bg-danger/10 text-danger',
  },
  UNAVAILABLE: {
    label: 'Temporarily unavailable',
    letter: 'U',
    icon: CircleSlash,
    className: 'border-input text-muted-foreground',
  },
};

export function BedStatusBadge({ status }: { status: BedStatus }) {
  const { label, icon: Icon, className } = BED_LOOK[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

export function CleaningBadge({ status }: { status: CleaningStatus }) {
  if (status === 'CLEAN') return <Badge tone="success">Clean</Badge>;
  return (
    <Badge tone="warning">{status === 'IN_PROGRESS' ? 'Being cleaned' : 'Needs cleaning'}</Badge>
  );
}

export const features = (items: string[]) => items.map(humanise).join(', ');

/** One facility at a time, starting with the role's own or the first. */
export function useFacilityChoice() {
  const { user } = useUser();
  const places = usePlaces();
  const [chosen, setChosen] = useState('');
  const facilities = places.data ?? [];
  const own = user.context.facility?.id ?? user.assignment.facility?.id;
  const facilityId = chosen || own || facilities[0]?.id || '';
  const picker =
    facilities.length > 1 ? (
      <SelectField
        label="Facility"
        className="sm:w-64 [&_label]:sr-only"
        value={facilityId}
        onChange={(event) => setChosen(event.target.value)}
      >
        {facilities.map((facility) => (
          <option key={facility.id} value={facility.id}>
            {facility.name}
          </option>
        ))}
      </SelectField>
    ) : null;
  return { facilityId, picker, places };
}

export function StayList({
  stays,
  label,
  showResident,
}: {
  stays: StayRecord[];
  label: string;
  showResident?: boolean;
}) {
  if (stays.length === 0) {
    return <p className="text-sm text-muted-foreground">No stays recorded.</p>;
  }
  return (
    <ul aria-label={label} className="divide-y text-sm">
      {stays.map((stay) => (
        <li key={stay.id} className="py-2">
          <p className="font-medium">
            {showResident
              ? (stay.resident?.name ?? 'Resident')
              : `Room ${stay.room}, bed ${stay.bed} · ${stay.facility}`}
            {showResident && ` · bed ${stay.bed}`}
          </p>
          <p className="text-muted-foreground">
            {formatDay(stay.startsOn)} to {stay.endsOn ? formatDay(stay.endsOn) : 'now'}
            {stay.temporary && ' · temporary'}
            {stay.endReason && ` · ${stay.endReason}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
