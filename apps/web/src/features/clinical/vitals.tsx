'use client';

import type { VitalEntry, VitalFlag } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { correctVitalsSchema, createVitalsSchema, VITAL_KEYS } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';
import { EscalationDialog } from './escalations';
import { localNow, type ResidentRef, ResidentLink, toInstant, useResidentField } from './shared';

export const VITALS: Record<(typeof VITAL_KEYS)[number], { label: string; unit: string }> = {
  systolic: { label: 'Systolic pressure', unit: 'mmHg' },
  diastolic: { label: 'Diastolic pressure', unit: 'mmHg' },
  heartRate: { label: 'Heart rate', unit: '/min' },
  temperature: { label: 'Temperature', unit: '°C' },
  respiratoryRate: { label: 'Respiratory rate', unit: '/min' },
  oxygenSaturation: { label: 'Oxygen saturation', unit: '%' },
  bloodGlucose: { label: 'Blood glucose', unit: 'mmol/L' },
  weight: { label: 'Weight', unit: 'kg' },
  pain: { label: 'Pain score, 0 to 10', unit: '/10' },
};

export const limitText = ({ low, high }: { low: number | null; high: number | null }) =>
  low === null ? `up to ${high}` : high === null ? `from ${low}` : `${low} to ${high}`;

const flagText = (flag: VitalFlag) =>
  `${humanise(flag.severity)}: ${humanise(flag.measure).toLowerCase()} ${flag.value}, approved range ${limitText(flag)}`;

const measureFields: FieldConfig[] = VITAL_KEYS.map((name) => ({
  name,
  label: `${VITALS[name].label} (${VITALS[name].unit})`,
  type: 'text',
}));

/** The form keeps text; the shared schema turns it into numbers and checks the ranges. */
function formSchema(correcting: boolean) {
  return z
    .object({
      residentId: z.string({ error: 'Choose a resident' }).min(1, 'Choose a resident'),
      takenAt: z.string().min(1, 'Enter a date and time'),
      note: z.string(),
      reason: z.string(),
      ...(Object.fromEntries(VITAL_KEYS.map((key) => [key, z.string().trim()])) as Record<
        (typeof VITAL_KEYS)[number],
        z.ZodString
      >),
    })
    .superRefine((values, context) => {
      const { residentId, reason, takenAt, ...rest } = values;
      if (!residentId) return;
      const body = { ...rest, takenAt: toInstant(takenAt) };
      const result = correcting
        ? correctVitalsSchema.safeParse({ ...body, reason })
        : createVitalsSchema.safeParse(body);
      for (const issue of result.error?.issues ?? []) {
        context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
      }
    });
}

export function VitalsDialog({
  residentId,
  correcting,
  onClose,
}: {
  residentId?: string;
  correcting?: VitalEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const resident = useResidentField(correcting?.resident.id ?? residentId, true);
  const [now] = useState(localNow);
  if (!resident.ready) return null;
  const taken = correcting
    ? (() => {
        const at = new Date(correcting.takenAt);
        return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
      })()
    : now;
  return (
    <EntityDialog
      title={correcting ? 'Correct vital signs' : 'Record vital signs'}
      description="Leave anything you did not measure empty."
      submitLabel={correcting ? 'Save correction' : 'Save measurements'}
      schema={formSchema(!!correcting)}
      fields={[
        ...resident.field,
        { name: 'takenAt', label: 'Measured at', type: 'datetime-local' },
        ...measureFields,
        { name: 'note', label: 'Note', type: 'textarea' },
        ...(correcting
          ? [{ name: 'reason', label: 'Reason for the correction', type: 'textarea' as const }]
          : []),
      ]}
      defaults={{
        ...resident.defaults,
        takenAt: taken,
        ...Object.fromEntries(
          VITAL_KEYS.map((key) => [key, String(correcting?.[key] ?? '')] as const),
        ),
        note: correcting?.note ?? '',
        reason: '',
      }}
      onSubmit={(values) => {
        const { residentId: id, reason, takenAt, ...rest } = values as Record<string, string>;
        const body = { ...rest, takenAt: toInstant(takenAt!) };
        return correcting
          ? save(
              'POST',
              `/clinical/vitals/${correcting.id}/corrections`,
              { ...body, reason },
              'Correction saved.',
            )
          : save('POST', `/clinical/residents/${id}/vitals`, body, 'Measurements saved.');
      }}
      onClose={onClose}
    />
  );
}

export function VitalsList({
  resident,
  headingLevel,
  initialFlagged = false,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
  initialFlagged?: boolean;
}) {
  const { can } = useUser();
  const [flagged, setFlagged] = useState(initialFlagged ? 'true' : '');
  const [dialog, setDialog] = useState<
    { kind: 'new' } | { kind: 'correct' | 'escalate'; entry: VitalEntry } | null
  >(null);
  const close = () => setDialog(null);
  const mayRecord = can('vitals.create') && resident?.open !== false;
  return (
    <>
      <ResourceList<VitalEntry>
        title="Vital signs"
        headingLevel={headingLevel}
        path="clinical/vitals"
        searchLabel="Search by resident"
        filters={{ flagged, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="Results"
            value={flagged}
            onChange={setFlagged}
            all="All measurements"
            options={[{ value: 'true', label: 'Outside approved limits' }]}
          />
        }
        create={
          mayRecord
            ? { label: 'Record vital signs', onClick: () => setDialog({ kind: 'new' }) }
            : undefined
        }
        renderItem={(item) => {
          const label = `${item.resident.name}, ${formatDateTime(item.takenAt)}`;
          return (
            <article className="grid w-full gap-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  {!resident && (
                    <>
                      <ResidentLink resident={item.resident} /> ·{' '}
                    </>
                  )}
                  <span className="font-medium">{formatDateTime(item.takenAt)}</span> ·{' '}
                  {item.recordedBy}
                </p>
                {item.flags.length > 0 ? (
                  <Badge tone="danger">Outside approved limits</Badge>
                ) : item.checked ? (
                  <Badge tone="success">Within approved limits</Badge>
                ) : (
                  <Badge tone="neutral">No approved limits applied</Badge>
                )}
              </div>
              <dl className="flex flex-wrap gap-x-5 gap-y-1">
                {VITAL_KEYS.filter((key) => item[key] !== null).map((key) => (
                  <div key={key} className="flex gap-1.5">
                    <dt className="text-muted-foreground">{VITALS[key].label.split(',')[0]}</dt>
                    <dd className="font-medium tabular-nums">
                      {item[key]} {VITALS[key].unit}
                    </dd>
                  </div>
                ))}
              </dl>
              {item.flags.map((flag) => (
                <p key={flag.measure} className="font-medium text-danger">
                  {flagText(flag)}
                </p>
              ))}
              {item.note && <p>{item.note}</p>}
              {item.correction && (
                <p className="text-muted-foreground">Corrected: {item.correction.reason}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {can('vitals.create') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Correct: ${label}`}
                    onClick={() => setDialog({ kind: 'correct', entry: item })}
                  >
                    Correct
                  </Button>
                )}
                {can('clinical_escalations.create') && item.flags.length > 0 && (
                  <Button
                    size="sm"
                    aria-label={`Escalate: ${label}`}
                    onClick={() => setDialog({ kind: 'escalate', entry: item })}
                  >
                    Escalate
                  </Button>
                )}
              </div>
            </article>
          );
        }}
      />
      {dialog?.kind === 'new' && <VitalsDialog residentId={resident?.id} onClose={close} />}
      {dialog?.kind === 'correct' && <VitalsDialog correcting={dialog.entry} onClose={close} />}
      {dialog?.kind === 'escalate' && (
        <EscalationDialog
          residentId={dialog.entry.resident.id}
          source="VITALS"
          summary={dialog.entry.flags.map(flagText).join('. ')}
          onClose={close}
        />
      )}
    </>
  );
}
