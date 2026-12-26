'use client';

import type { CareRecordEntry, ChecklistSlot } from '@carenest/types';
import {
  CARE_CATEGORIES,
  CARE_OUTCOMES,
  correctCareSchema,
  OBSERVATION_CATEGORIES,
  observationSchema,
  recordCareSchema,
} from '@carenest/validation';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useCareSave } from '@/features/offline/offline';
import { useSave } from '@/features/organizations/shared';
import { choices } from '@/features/residents/shared';

const outcomeFields = (category?: string): FieldConfig[] => [
  { name: 'outcome', label: 'Outcome', type: 'select', options: choices(CARE_OUTCOMES) },
  ...(category === 'HYDRATION'
    ? [{ name: 'amount', label: 'Amount drunk (ml)', type: 'number' as const }]
    : category === 'MEALS'
      ? [{ name: 'amount', label: 'Meal eaten (%)', type: 'number' as const }]
      : []),
  {
    name: 'note',
    label: 'Notes',
    type: 'textarea',
    hint: 'Required unless the care was fully done.',
  },
  { name: 'followUp', label: 'Follow-up needed', hint: 'What should happen next, if anything.' },
];

export function RecordSlotDialog({
  residentId,
  name,
  date,
  slot,
  onClose,
}: {
  residentId: string;
  name: string;
  date: string;
  slot: ChecklistSlot;
  onClose: () => void;
}) {
  const save = useCareSave();
  return (
    <EntityDialog
      title={`${slot.title}, ${slot.dueTime}`}
      description={name}
      submitLabel="Save entry"
      schema={recordCareSchema}
      fields={outcomeFields(slot.category)}
      defaults={{
        residentId,
        careDate: date,
        activityId: slot.activityId,
        dueTime: slot.dueTime,
        outcome: 'DONE',
        amount: null,
        note: '',
        followUp: '',
      }}
      onSubmit={(body) => save('/care/records', body, 'Care recorded.')}
      offlineCapable
      onClose={onClose}
    />
  );
}

export function RecordOtherDialog({
  residentId,
  name,
  date,
  onClose,
}: {
  residentId: string;
  name: string;
  date: string;
  onClose: () => void;
}) {
  const save = useCareSave();
  return (
    <EntityDialog
      title="Record other care"
      description={name}
      submitLabel="Save entry"
      schema={recordCareSchema}
      fields={[
        { name: 'category', label: 'Category', type: 'select', options: choices(CARE_CATEGORIES) },
        { name: 'title', label: 'What was done' },
        ...outcomeFields(),
      ]}
      defaults={{
        residentId,
        careDate: date,
        activityId: null,
        dueTime: '',
        category: 'WELLBEING',
        title: '',
        outcome: 'DONE',
        note: '',
        followUp: '',
      }}
      onSubmit={(body) => save('/care/records', body, 'Care recorded.')}
      offlineCapable
      onClose={onClose}
    />
  );
}

export function CorrectRecordDialog({
  record,
  onClose,
}: {
  record: CareRecordEntry;
  onClose: () => void;
}) {
  const save = useSave();
  return (
    <EntityDialog
      title={`Correct: ${record.title}`}
      description="The earlier entry is kept and shown with the correction."
      submitLabel="Save correction"
      schema={correctCareSchema}
      fields={outcomeFields(record.category)}
      defaults={{
        outcome: record.outcome,
        amount: record.amount,
        note: '',
        followUp: record.followUp ?? '',
      }}
      onSubmit={(body) =>
        save('POST', `/care/records/${record.id}/corrections`, body, 'Correction saved.')
      }
      onClose={onClose}
    />
  );
}

export function ObservationDialog({
  residentId,
  name,
  onClose,
}: {
  residentId: string;
  name: string;
  onClose: () => void;
}) {
  const save = useSave();
  return (
    <EntityDialog
      title="Add observation"
      description={`${name}. For an emergency, alert a colleague directly: this sends no alarm.`}
      submitLabel="Save observation"
      schema={observationSchema}
      fields={[
        {
          name: 'category',
          label: 'About',
          type: 'select',
          options: choices(OBSERVATION_CATEGORIES),
        },
        { name: 'note', label: 'What you noticed', type: 'textarea' },
        {
          name: 'concern',
          label: 'Needs a colleague’s attention',
          type: 'boolean',
          options: [
            { value: 'false', label: 'No' },
            { value: 'true', label: 'Yes' },
          ],
        },
      ]}
      defaults={{ category: 'GENERAL', note: '', concern: false }}
      onSubmit={(body) =>
        save('POST', `/care/residents/${residentId}/observations`, body, 'Observation saved.')
      }
      onClose={onClose}
    />
  );
}
