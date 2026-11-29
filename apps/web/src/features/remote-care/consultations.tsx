'use client';

import type { ConsultationEntry, ConsultationOptions } from '@carenest/types';
import { Alert, Button } from '@carenest/ui';
import {
  cancelConsultationSchema,
  completeConsultationSchema,
  CONSULTATION_STATUSES,
  consultationConsentSchema,
  createConsultationSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay, today } from '@/features/residents/shared';

function Schedule({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useRecords<ConsultationOptions>('consultations/options');
  if (!options.data) return null;
  const { residents, clinicians, relatives } = options.data;
  const named = (rows: { id: string; name: string }[]) =>
    rows.map((row) => ({ value: row.id, label: row.name }));
  return (
    <EntityDialog
      title="Schedule a consultation"
      description="Times are the facility’s own clock. No video service is connected."
      submitLabel="Schedule"
      schema={formSchema(
        {
          residentId: z.string().nullable(),
          clinicianId: z.string().nullable(),
          date: z.string(),
          startTime: z.string(),
          durationMinutes: z.number().nullable(),
          reason: z.string(),
          invitedUserId: z.string().nullable(),
        },
        createConsultationSchema,
      )}
      fields={[
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Choose a resident',
          options: named(residents),
          resets: ['invitedUserId'],
        },
        {
          name: 'clinicianId',
          label: 'Clinician',
          type: 'select',
          placeholder: 'Choose a clinician',
          options: named(clinicians),
        },
        { name: 'date', label: 'Date', type: 'date' },
        { name: 'startTime', label: 'Starts', type: 'time' },
        { name: 'durationMinutes', label: 'Minutes', type: 'number' },
        { name: 'reason', label: 'Reason' },
        {
          name: 'invitedUserId',
          label: 'Invite a family member (optional)',
          type: 'select',
          placeholder: 'Nobody',
          options: (values) => named(relatives.filter((r) => r.residentId === values.residentId)),
        },
      ]}
      defaults={{
        residentId: null,
        clinicianId: null,
        date: today(),
        startTime: '10:00',
        durationMinutes: 20,
        reason: '',
        invitedUserId: null,
      }}
      onSubmit={(values) => save('POST', '/consultations', values, 'Consultation scheduled.')}
      onClose={onClose}
    />
  );
}

type Step = 'consent' | 'complete' | 'cancel';

function StepDialog({
  step,
  entry,
  onClose,
}: {
  step: Step;
  entry: ConsultationEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: entry.version });
  const config = {
    consent: {
      title: 'Record consent',
      submit: 'Save consent',
      path: 'consent',
      done: 'Consent recorded.',
      schema: formSchema({ consentBy: z.string() }, consultationConsentSchema, toBody),
      fields: [
        {
          name: 'consentBy',
          label: 'Who agreed',
          hint: 'The resident, or the person with authority to decide for them.',
        },
      ],
      defaults: { consentBy: entry.resident.name },
    },
    complete: {
      title: 'Write up the consultation',
      submit: 'Complete consultation',
      path: 'completion',
      done: 'Consultation completed.',
      schema: formSchema(
        { notes: z.string(), followUpOn: z.string() },
        completeConsultationSchema,
        toBody,
      ),
      fields: [
        { name: 'notes', label: 'Consultation notes', type: 'textarea' as const },
        { name: 'followUpOn', label: 'Follow up on (optional)', type: 'date' as const },
      ],
      defaults: { notes: '', followUpOn: '' },
    },
    cancel: {
      title: 'Cancel the consultation',
      submit: 'Cancel consultation',
      path: 'cancellation',
      done: 'Consultation cancelled.',
      schema: formSchema({ reason: z.string() }, cancelConsultationSchema, toBody),
      fields: [{ name: 'reason', label: 'Reason', type: 'textarea' as const }],
      defaults: { reason: '' },
    },
  }[step];
  return (
    <EntityDialog
      title={config.title}
      description={`${entry.resident.name}, ${formatDay(entry.date)} at ${entry.startTime}`}
      submitLabel={config.submit}
      schema={config.schema}
      fields={config.fields}
      defaults={config.defaults}
      onSubmit={(values) =>
        save(
          'POST',
          `/consultations/${entry.id}/${config.path}`,
          toBody(values as Record<string, unknown>),
          config.done,
        )
      }
      onClose={onClose}
    />
  );
}

export function Consultations() {
  const { can } = useUser();
  const manage = can('telemedicine.manage');
  const act = manage || can('telemedicine.consult');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<{ step: Step; entry: ConsultationEntry } | null>(null);
  return (
    <div className="grid gap-4">
      <Alert>
        Video calls are not available: no provider is connected. Hold consultations by telephone or
        in person and record them here. Nothing is recorded automatically.
      </Alert>
      <ResourceList<ConsultationEntry>
        title="Consultations"
        path="consultations"
        searchLabel="Search by reason or surname"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(CONSULTATION_STATUSES)}
          />
        }
        create={
          manage ? { label: 'Schedule consultation', onClick: () => setCreating(true) } : undefined
        }
        renderItem={(entry) => {
          const label = `${entry.resident.name}, ${formatDay(entry.date)}`;
          const closed = ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(entry.status);
          const button = (step: Step, text: string) => (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`${text}: ${entry.reason}`}
              onClick={() => setOpen({ step, entry })}
            >
              {text}
            </Button>
          );
          return (
            <>
              <div className="min-w-0 flex-1 text-sm">
                <h2 className="font-medium">{entry.reason}</h2>
                <p className="text-muted-foreground">
                  {label} at {entry.startTime} · {entry.durationMinutes} min ·{' '}
                  {entry.clinician.name}
                  {entry.invited ? ` · with ${entry.invited}` : ''}
                </p>
                <p className="text-muted-foreground">
                  {entry.consent ? `Consent from ${entry.consent.by}` : 'No consent recorded'}
                  {entry.followUpOn ? ` · follow up ${formatDay(entry.followUpOn)}` : ''}
                  {entry.cancelReason ? ` · ${entry.cancelReason}` : ''}
                </p>
                {entry.notes && <p className="whitespace-pre-line">{entry.notes}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <State value={entry.status} />
                {act && !closed && (
                  <>
                    {entry.status === 'SCHEDULED' &&
                      (entry.consent ? (
                        <ActionButton
                          label="Patient waiting"
                          name={entry.reason}
                          path={`/consultations/${entry.id}/status`}
                          body={{ status: 'WAITING', version: entry.version }}
                          message="Marked as waiting."
                        />
                      ) : (
                        button('consent', 'Record consent')
                      ))}
                    {entry.status === 'WAITING' && entry.mine && (
                      <ActionButton
                        label="Start"
                        name={entry.reason}
                        path={`/consultations/${entry.id}/status`}
                        body={{ status: 'IN_PROGRESS', version: entry.version }}
                        message="Consultation started."
                      />
                    )}
                    {entry.status === 'IN_PROGRESS' && entry.mine && button('complete', 'Complete')}
                    {entry.status !== 'IN_PROGRESS' && button('cancel', 'Cancel')}
                  </>
                )}
              </div>
            </>
          );
        }}
      />
      {creating && <Schedule onClose={() => setCreating(false)} />}
      {open && <StepDialog {...open} onClose={() => setOpen(null)} />}
    </div>
  );
}
