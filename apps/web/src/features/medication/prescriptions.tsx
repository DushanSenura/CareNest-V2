'use client';

import type { PrescriptionEntry } from '@carenest/types';
import { PRESCRIPTION_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { type ResidentRef, State } from '@/features/clinical/shared';
import { choices, FilterSelect } from '@/features/residents/shared';
import { PrescriptionDialog } from './prescription-dialog';
import { courseText, directions, PrescriptionWarnings, VerificationBadge } from './shared';

export function PrescriptionsList({
  resident,
  headingLevel,
  initialAttention = '',
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
  initialAttention?: string;
}) {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [attention, setAttention] = useState(initialAttention);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<PrescriptionEntry>
        title="Prescriptions"
        headingLevel={headingLevel}
        path="medication/prescriptions"
        searchLabel="Search by medicine or resident"
        filters={{ status, attention, residentId: resident?.id }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(PRESCRIPTION_STATUSES)}
            />
            <FilterSelect
              label="Needs attention"
              value={attention}
              onChange={setAttention}
              all="Everything"
              options={[
                { value: 'unverified', label: 'Not verified' },
                { value: 'queried', label: 'Open query' },
                { value: 'review', label: 'Review due' },
              ]}
            />
          </div>
        }
        create={
          can('medications.prescribe') && resident?.open !== false
            ? { label: 'New prescription', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`${href('prescriptions')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.medication.label}
                {!resident && `: ${item.resident.name}`}
              </Link>
              <span className="flex flex-wrap gap-2">
                {item.reviewDue && <State value="ALERT" label="Review due" />}
                <VerificationBadge item={item} />
                <State value={item.status} />
              </span>
            </div>
            <p>{directions(item)}</p>
            <p className="text-muted-foreground">
              {courseText(item)} · {item.prescriber}
            </p>
            <PrescriptionWarnings item={item} />
          </article>
        )}
      />
      {creating && (
        <PrescriptionDialog residentId={resident?.id} onClose={() => setCreating(false)} />
      )}
    </>
  );
}
