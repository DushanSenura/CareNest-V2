'use client';

import type { PrescriptionDetail } from '@carenest/types';
import { Button } from '@carenest/ui';
import {
  prescriptionNoteSchema,
  prescriptionReviewSchema,
  prescriptionStatusSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { AllergyNotice, ResidentLink, State } from '@/features/clinical/shared';
import { DispenseDialog, RequestSupplyDialog } from '@/features/medication/dispense-dialogs';
import { PrescriptionDialog } from '@/features/medication/prescription-dialog';
import {
  courseText,
  directions,
  PrescriptionWarnings,
  VerificationBadge,
} from '@/features/medication/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts, formatDay, today } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

type Editing =
  | 'verify'
  | 'query'
  | 'answer'
  | 'review'
  | 'amend'
  | 'request'
  | 'dispense'
  | 'ACTIVE'
  | 'ON_HOLD'
  | 'DISCONTINUED';

const STATUS_TITLES = {
  ACTIVE: 'Resume prescription',
  ON_HOLD: 'Put on hold',
  DISCONTINUED: 'Discontinue prescription',
} as const;

function Prescription({ item }: { item: PrescriptionDetail }) {
  const { can, href, user } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const current = item.status === 'ACTIVE' || item.status === 'ON_HOLD';
  const own = item.prescriber === `${user.firstName} ${user.lastName}`;
  const base = `/medication/prescriptions/${item.id}`;
  const { version } = item;
  const target = {
    prescriptionId: item.id,
    medication: item.medication,
    residentName: item.resident.name,
  };
  const action = (label: string, value: Editing, primary = false) => (
    <Button variant={primary ? 'primary' : 'secondary'} onClick={() => setEditing(value)}>
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={item.medication.label} description="Prescription" />
        <State value={item.status} />
        <VerificationBadge item={item} />
      </div>
      {current && (
        <div className="flex flex-wrap gap-2">
          {can('medications.dispense') &&
            !item.verified &&
            !item.openQuery &&
            action('Verify', 'verify', true)}
          {can('medications.dispense') &&
            item.verified &&
            item.status === 'ACTIVE' &&
            action('Dispense', 'dispense', true)}
          {(can('medications.administer') || can('medications.prescribe')) &&
            item.status === 'ACTIVE' &&
            action('Request supply', 'request')}
          {can('medications.review') && !own && !item.openQuery && action('Raise query', 'query')}
          {can('medications.prescribe') && item.openQuery && action('Answer query', 'answer', true)}
          {can('medications.review') && action('Record review', 'review')}
          {can('medications.prescribe') && (
            <>
              {action('Amend', 'amend')}
              {item.status === 'ACTIVE'
                ? action('Put on hold', 'ON_HOLD')
                : action('Resume', 'ACTIVE')}
              {action('Discontinue', 'DISCONTINUED')}
            </>
          )}
        </div>
      )}
      <PrescriptionWarnings item={item} />
      <Panel title="Prescription">
        <div className="grid gap-3 text-sm">
          <p>
            <ResidentLink resident={item.resident} />
          </p>
          {item.allergies && <AllergyNotice warning={item.allergies} />}
          <p className="font-medium">{directions(item)}</p>
          <Facts
            items={[
              ['Course', courseText(item)],
              ['Review due', formatDay(item.reviewOn)],
              ['Prescriber', item.prescriber],
              ['Instructions', item.instructions],
              [
                'Pharmacy verification',
                item.verified && `${item.verified.by}, ${formatDateTime(item.verified.at)}`,
              ],
              ['Held for the resident', `${item.supply} × ${item.medication.unit}`],
              ...(item.statusReason
                ? [['Reason for status', item.statusReason] as [string, string]]
                : []),
            ]}
          />
          <div className="flex flex-wrap gap-4">
            {item.replaces && (
              <Link
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
                href={`${href('prescriptions')}/${item.replaces}`}
              >
                Earlier version
              </Link>
            )}
            {item.replacedBy && (
              <Link
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
                href={`${href('prescriptions')}/${item.replacedBy}`}
              >
                Replacement
              </Link>
            )}
          </div>
        </div>
      </Panel>
      <Panel title="History">
        <ol aria-label="Prescription history" className="divide-y text-sm">
          {item.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.kind)}</p>
              {event.note && <p className="whitespace-pre-line">{event.note}</p>}
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>

      {editing === 'amend' && <PrescriptionDialog amending={item} onClose={close} />}
      {editing === 'request' && <RequestSupplyDialog target={target} onClose={close} />}
      {editing === 'dispense' && <DispenseDialog target={target} onClose={close} />}
      {editing === 'verify' && (
        <ConfirmDialog
          title="Verify this prescription?"
          description={`${item.resident.name}: ${item.medication.label}. ${directions(item)}`}
          action="Confirm verification"
          onConfirm={() =>
            save('POST', `${base}/verification`, { version }, 'Prescription verified.')
          }
          onClose={close}
        />
      )}
      {(editing === 'query' || editing === 'answer') && (
        <EntityDialog
          title={editing === 'query' ? 'Raise a pharmacy query' : 'Answer the query'}
          description={
            editing === 'query'
              ? 'Dispensing stops until the prescriber answers.'
              : item.openQuery?.text
          }
          submitLabel={editing === 'query' ? 'Send query' : 'Send answer'}
          schema={prescriptionNoteSchema}
          fields={[{ name: 'note', label: 'Message', type: 'textarea' }]}
          defaults={{ note: '', version }}
          onSubmit={(body) =>
            save('POST', `${base}/${editing === 'query' ? 'queries' : 'answers'}`, body, 'Saved.')
          }
          onClose={close}
        />
      )}
      {editing === 'review' && (
        <EntityDialog
          title="Medication review"
          submitLabel="Save review"
          schema={prescriptionReviewSchema}
          fields={[
            { name: 'note', label: 'Review findings', type: 'textarea' },
            { name: 'nextReviewOn', label: 'Next review date', type: 'date' },
          ]}
          defaults={{
            note: '',
            nextReviewOn: item.reviewOn > today() ? item.reviewOn : '',
            version,
          }}
          onSubmit={(body) => save('POST', `${base}/reviews`, body, 'Review saved.')}
          onClose={close}
        />
      )}
      {(editing === 'ACTIVE' || editing === 'ON_HOLD' || editing === 'DISCONTINUED') && (
        <EntityDialog
          title={STATUS_TITLES[editing]}
          description={
            editing === 'DISCONTINUED'
              ? 'A discontinued prescription cannot be resumed.'
              : undefined
          }
          submitLabel="Confirm"
          schema={prescriptionStatusSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ status: editing, reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/status`, body, 'Prescription updated.')}
          onClose={close}
        />
      )}
    </>
  );
}

function PrescriptionView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const prescription = useQuery({
    queryKey: ['medication', 'prescription', id],
    queryFn: ({ signal }) => getData<PrescriptionDetail>(`/medication/prescriptions/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('prescriptions')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All prescriptions
      </Link>
      <Loaded query={prescription}>{(data) => <Prescription item={data} />}</Loaded>
    </div>
  );
}

export default function PrescriptionPage() {
  return (
    <RequireAccess anyOf={['medications.read']}>
      <PrescriptionView />
    </RequireAccess>
  );
}
