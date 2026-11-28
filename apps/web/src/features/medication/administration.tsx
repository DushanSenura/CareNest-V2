'use client';

import type { AdministrationEntry, PrescriptionEntry } from '@carenest/types';
import {
  ADMINISTRATION_OUTCOMES,
  administerSchema,
  correctAdministrationSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import {
  localNow,
  type ResidentRef,
  ResidentLink,
  State,
  toInstant,
} from '@/features/clinical/shared';
import { choices, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';
import { amount, directions, useOnce } from './shared';

export interface DoseTarget {
  prescription: PrescriptionEntry;
  date: string;
  /** Null for an as-needed dose. */
  time: string | null;
}

const text = z.string();
function formSchema(extra: object, correcting: boolean) {
  return z
    .object({
      outcome: text,
      occurredAt: text.min(1, 'Enter a date and time'),
      dose: text.trim(),
      reason: text,
      escalate: z.boolean(),
      correctionReason: text,
    })
    .superRefine((values, context) => {
      const { occurredAt, escalate, correctionReason, ...rest } = values;
      if (!occurredAt) return;
      const given = values.outcome === 'ADMINISTERED';
      const body = { ...rest, dose: given ? rest.dose : '', occurredAt: toInstant(occurredAt) };
      const result = correcting
        ? correctAdministrationSchema.safeParse({ ...body, correctionReason })
        : administerSchema.safeParse({ ...body, escalate, ...extra });
      for (const issue of result.error?.issues ?? []) {
        context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
      }
    });
}

const localOf = (instant: string) => {
  const at = new Date(instant);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Records one dose, or corrects an earlier entry without removing it. */
export function DoseDialog({
  target,
  correcting,
  onClose,
}: {
  target: DoseTarget;
  correcting?: AdministrationEntry;
  onClose: () => void;
}) {
  const { can } = useUser();
  const once = useOnce();
  const { prescription, date, time } = target;
  // A past day defaults to the scheduled time, today to now.
  const [now] = useState(() => (date === today() || !time ? localNow() : `${date}T${time}`));
  const identity = {
    prescriptionId: prescription.id,
    scheduledDate: date,
    scheduledTime: time,
  };
  const outcomes = time
    ? ADMINISTRATION_OUTCOMES
    : ADMINISTRATION_OUTCOMES.filter((outcome) => outcome !== 'MISSED');
  const escalates = !correcting && can('clinical_escalations.create');
  return (
    <EntityDialog
      title={correcting ? 'Correct entry' : 'Record dose'}
      description={`${prescription.resident.name}: ${prescription.medication.label}${
        time ? `, ${time} on ${formatDay(date)}` : ', as needed'
      }. ${directions(prescription)}`}
      submitLabel={correcting ? 'Save correction' : 'Save entry'}
      schema={formSchema(identity, !!correcting)}
      fields={[
        { name: 'outcome', label: 'Outcome', type: 'select', options: choices(outcomes) },
        { name: 'occurredAt', label: 'When', type: 'datetime-local' },
        {
          name: 'dose',
          label: `Dose given (${prescription.medication.unit})`,
          hidden: (values) => values.outcome !== 'ADMINISTERED',
        },
        {
          name: 'reason',
          label: time ? 'Reason, if not given in full' : 'Why it was needed, or not given',
          type: 'textarea',
        },
        ...(escalates
          ? [
              {
                name: 'escalate',
                label: 'Escalate to a doctor',
                type: 'boolean' as const,
                options: [
                  { value: 'false', label: 'No' },
                  { value: 'true', label: 'Yes' },
                ],
                hidden: (values: Record<string, unknown>) => values.outcome === 'ADMINISTERED',
              },
            ]
          : []),
        ...(correcting
          ? [
              {
                name: 'correctionReason',
                label: 'Reason for the correction',
                type: 'textarea' as const,
              },
            ]
          : []),
      ]}
      defaults={{
        outcome: correcting?.outcome ?? 'ADMINISTERED',
        occurredAt: correcting ? localOf(correcting.occurredAt) : now,
        dose: String(correcting?.dose ?? prescription.dose),
        reason: correcting?.reason ?? '',
        escalate: false,
        correctionReason: '',
      }}
      onSubmit={(raw) => {
        const values = raw as Record<string, string> & { escalate: boolean };
        const body = {
          outcome: values.outcome,
          occurredAt: toInstant(values.occurredAt!),
          dose: values.outcome === 'ADMINISTERED' ? values.dose : '',
          reason: values.reason,
        };
        return correcting
          ? once(
              `/medication/administrations/${correcting.id}/corrections`,
              { ...body, correctionReason: values.correctionReason },
              'Correction saved.',
            )
          : once(
              '/medication/administrations',
              { ...body, ...identity, escalate: values.escalate },
              'Entry saved.',
            );
      }}
      onClose={onClose}
    />
  );
}

export function AdministrationsList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const [filter, setFilter] = useState('');
  return (
    <ResourceList<AdministrationEntry>
      title="Administration records"
      headingLevel={headingLevel}
      path="medication/administrations"
      searchLabel="Search by resident or medicine"
      filters={{
        residentId: resident?.id,
        exceptions: filter === 'exceptions' ? 'true' : undefined,
      }}
      filterControls={
        <FilterSelect
          label="Outcomes"
          value={filter}
          onChange={setFilter}
          all="All outcomes"
          options={[{ value: 'exceptions', label: 'Not given' }]}
        />
      }
      renderItem={(item) => (
        <article className="grid w-full gap-1 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>
              <span className="font-medium">{item.medication.label}</span>
              {!resident && (
                <>
                  {' '}
                  · <ResidentLink resident={item.resident} />
                </>
              )}
            </p>
            <span className="flex gap-2">
              {item.escalated && <State value="ALERT" label="Escalated" />}
              <State value={item.outcome} />
            </span>
          </div>
          <p className="text-muted-foreground">
            {formatDay(item.scheduledDate)} {item.scheduledTime ?? 'as needed'} ·{' '}
            {item.dose !== null && `${amount(item.dose, item.medication.unit)} · `}
            {formatDateTime(item.occurredAt)} · {item.recordedBy}
          </p>
          {item.reason && <p>{item.reason}</p>}
          {item.correction && <p>Corrected: {item.correction.reason}</p>}
        </article>
      )}
    />
  );
}
