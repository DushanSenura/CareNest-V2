'use client';

import type { MedicationSchedule } from '@carenest/types';
import { Alert, Badge, Button, Card, EmptyState, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Pill } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { AllergyNotice, ResidentLink, State } from '@/features/clinical/shared';
import { DoseDialog, type DoseTarget } from '@/features/medication/administration';
import { amount, directions, PrescriptionWarnings, useOnce } from '@/features/medication/shared';
import { Loaded, PageTitle } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

type Person = MedicationSchedule['residents'][number];
type Dose = Person['doses'][number];
type Entry = NonNullable<Dose['record']>;

/** One confirmation naming the resident, medicine and dose, then the entry. */
function ConfirmGiven({ target, onClose }: { target: DoseTarget; onClose: () => void }) {
  const once = useOnce();
  const { prescription, date, time } = target;
  const given = amount(prescription.dose, prescription.medication.unit);
  return (
    <ConfirmDialog
      title="Record as given now?"
      description={`${prescription.resident.name}: ${given} of ${prescription.medication.label}, ${humanise(prescription.route).toLowerCase()}, due ${time}. Check the resident, medicine, dose, route and allergies first.`}
      action="Confirm given"
      onConfirm={() =>
        once(
          '/medication/administrations',
          {
            prescriptionId: prescription.id,
            scheduledDate: date,
            scheduledTime: time,
            outcome: 'ADMINISTERED',
            occurredAt: new Date().toISOString(),
            dose: prescription.dose,
          },
          'Dose recorded as given.',
        )
      }
      onClose={onClose}
    />
  );
}

function Recorded({ record }: { record: Entry }) {
  return (
    <p className="text-muted-foreground">
      {record.dose !== null && `${amount(record.dose, record.medication.unit)} · `}
      {new Date(record.occurredAt).toLocaleTimeString([], { timeStyle: 'short' })} ·{' '}
      {record.recordedBy}
      {record.reason && ` · ${record.reason}`}
      {record.correction && ` · corrected: ${record.correction.reason}`}
    </p>
  );
}

function ResidentMedication({ person, data }: { person: Person; data: MedicationSchedule }) {
  const [confirming, setConfirming] = useState<DoseTarget | null>(null);
  const [recording, setRecording] = useState<{ target: DoseTarget; entry?: Entry } | null>(null);
  const { name } = person.resident;
  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          <ResidentLink resident={person.resident} />
        </h2>
        {person.away && <Badge tone="warning">Away</Badge>}
      </div>
      <AllergyNotice warning={person.allergies} />
      {person.doses.length > 0 && (
        <ul aria-label={`Medication for ${name}`} className="divide-y text-sm">
          {person.doses.map((dose) => {
            const item = dose.prescription;
            const target = { prescription: item, date: data.date, time: dose.scheduledTime };
            const label = `${item.medication.label} at ${dose.scheduledTime} for ${name}`;
            // A stopped prescription still accepts entries for doses that fell due before.
            const may = data.open && item.status !== 'ON_HOLD';
            return (
              <li key={`${item.id}:${dose.scheduledTime}`} className="grid gap-1.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold tabular-nums">{dose.scheduledTime}</span>
                  <span className="min-w-0 flex-1 font-medium">{item.medication.label}</span>
                  {item.status !== 'ACTIVE' && <State value={item.status} />}
                  <State value={dose.state} />
                </div>
                <p>{directions(item)}</p>
                {item.instructions && <p>{item.instructions}</p>}
                {!item.verified && !dose.record && (
                  <p className="text-warning">Not yet verified by pharmacy.</p>
                )}
                <PrescriptionWarnings item={item} />
                {dose.record && <Recorded record={dose.record} />}
                {may && (
                  <div className="flex flex-wrap gap-2">
                    {!dose.record &&
                      item.status === 'ACTIVE' &&
                      dose.state !== 'UPCOMING' &&
                      data.date === data.today && (
                        <Button
                          size="sm"
                          aria-label={`Given: ${label}`}
                          disabled={item.allergyConflicts.length > 0 && !item.allergyOverride}
                          onClick={() => setConfirming(target)}
                        >
                          Given
                        </Button>
                      )}
                    {!dose.record && dose.state !== 'UPCOMING' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Record details: ${label}`}
                        onClick={() => setRecording({ target })}
                      >
                        Record details
                      </Button>
                    )}
                    {dose.record && (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Correct: ${label}`}
                        onClick={() => setRecording({ target, entry: dose.record! })}
                      >
                        Correct
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {person.asNeeded.length > 0 && (
        <div className="grid gap-2 border-t pt-3 text-sm">
          <h3 className="font-semibold">As needed</h3>
          <ul aria-label={`As-needed medication for ${name}`} className="divide-y">
            {person.asNeeded.map(({ prescription: item, given }) => {
              const target = { prescription: item, date: data.date, time: null };
              return (
                <li key={item.id} className="grid gap-1.5 py-2.5">
                  <p className="font-medium">{item.medication.label}</p>
                  <p>{directions(item)}</p>
                  <PrescriptionWarnings item={item} />
                  {given.map((record) => (
                    <div key={record.id} className="flex flex-wrap items-center gap-2">
                      <State value={record.outcome} />
                      <Recorded record={record} />
                      {data.open && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Correct: ${item.medication.label} as needed for ${name}`}
                          onClick={() => setRecording({ target, entry: record })}
                        >
                          Correct
                        </Button>
                      )}
                    </div>
                  ))}
                  {data.open && item.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="justify-self-start"
                      aria-label={`Record dose: ${item.medication.label} for ${name}`}
                      onClick={() => setRecording({ target })}
                    >
                      Record dose
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {confirming && <ConfirmGiven target={confirming} onClose={() => setConfirming(null)} />}
      {recording && (
        <DoseDialog
          target={recording.target}
          correcting={recording.entry}
          onClose={() => setRecording(null)}
        />
      )}
    </Card>
  );
}

function Schedule() {
  const { can } = useUser();
  const [date, setDate] = useState(today);
  const schedule = useQuery({
    queryKey: ['medication', 'schedule', date],
    enabled: !!date,
    queryFn: ({ signal }) =>
      getData<MedicationSchedule>(`/medication/schedule?date=${date}`, signal),
    refetchInterval: 60_000,
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Medication schedule"
        description="Doses due for the residents you can reach."
      />
      <div className="max-w-52">
        <TextField
          label="Date"
          type="date"
          value={date}
          max={today()}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>
      <Loaded query={schedule}>
        {(data) => (
          <>
            {!data.open && can('medications.administer') && (
              <Alert>
                Doses can be recorded for today and yesterday. {formatDay(data.date)} is read-only.
              </Alert>
            )}
            {data.residents.length === 0 ? (
              <Card>
                <EmptyState icon={Pill} title="No medication scheduled" />
              </Card>
            ) : (
              <div className="grid items-start gap-4 xl:grid-cols-2">
                {data.residents.map((person) => (
                  <ResidentMedication key={person.resident.id} person={person} data={data} />
                ))}
              </div>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function MedicationSchedulePage() {
  return (
    <RequireAccess anyOf={['medications.read']}>
      <Schedule />
    </RequireAccess>
  );
}
