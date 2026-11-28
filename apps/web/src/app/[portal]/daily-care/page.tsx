'use client';

import type { CareRecordEntry, Checklist, ChecklistSlot } from '@carenest/types';
import { Alert, Badge, Button, Card, EmptyState, TextField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, ClipboardCheck, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  CorrectRecordDialog,
  ObservationDialog,
  RecordOtherDialog,
  RecordSlotDialog,
} from '@/features/care/record-dialogs';
import { PriorityBadge, SlotBadge } from '@/features/care/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { AllergyNotice } from '@/features/clinical/shared';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle } from '@/features/platform/section';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';

type Person = Checklist['residents'][number];

function RecordNote({ record }: { record: CareRecordEntry }) {
  return (
    <div className="text-xs text-muted-foreground">
      <p>
        {record.recordedBy}
        {record.amount !== null &&
          ` · ${record.amount}${record.category === 'MEALS' ? '%' : ' ml'}`}
        {record.note && ` · ${record.note}`}
        {record.followUp && ` · Follow up: ${record.followUp}`}
      </p>
      {record.earlier.map((item) => (
        <p key={item.recordedAt}>
          Corrected. Earlier: {humanise(item.outcome)} by {item.recordedBy}
          {item.note && ` · ${item.note}`}
        </p>
      ))}
    </div>
  );
}

function ResidentCard({ person, checklist }: { person: Person; checklist: Checklist }) {
  const { user, can } = useUser();
  const save = useSave();
  const [recording, setRecording] = useState<ChecklistSlot | null>(null);
  const [correcting, setCorrecting] = useState<CareRecordEntry | null>(null);
  const [adding, setAdding] = useState<'care' | 'observation' | null>(null);
  const { id, name } = person.resident;
  const quick = useMutation({
    mutationFn: (slot: ChecklistSlot) =>
      save(
        'POST',
        '/care/records',
        {
          residentId: id,
          careDate: checklist.date,
          activityId: slot.activityId,
          dueTime: slot.dueTime,
          outcome: 'DONE',
        },
        `${slot.title}: done.`,
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const mayCorrect = (record: CareRecordEntry) =>
    can('daily_care.review') ||
    (checklist.open && record.recordedBy === `${user.firstName} ${user.lastName}`);
  const close = () => setRecording(null);

  return (
    <Card className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{name}</h2>
        {person.away && <Badge tone="warning">Away</Badge>}
      </div>
      {person.allergies && <AllergyNotice warning={person.allergies} />}
      {(person.instructions || person.preferences) && (
        <div className="rounded-lg bg-primary/5 p-3 text-sm">
          {person.instructions && <p>{person.instructions}</p>}
          {person.preferences && <p>Preferences: {person.preferences}</p>}
        </div>
      )}
      {person.slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {person.away ? 'No care is expected while away.' : 'No care is scheduled.'}
        </p>
      ) : (
        <ul aria-label={`Care for ${name}`} className="divide-y">
          {person.slots.map((slot) => {
            const label = `${slot.title} at ${slot.dueTime} for ${name}`;
            return (
              <li key={`${slot.activityId}-${slot.dueTime}`} className="grid gap-1.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold tabular-nums">{slot.dueTime}</span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{slot.title}</span>
                  <PriorityBadge priority={slot.priority} />
                  <SlotBadge state={slot.state} />
                </div>
                {slot.instructions && (
                  <p className="text-sm text-muted-foreground">{slot.instructions}</p>
                )}
                {slot.record && <RecordNote record={slot.record} />}
                <div className="flex flex-wrap gap-2">
                  {!slot.record && checklist.open && (
                    <>
                      <Button
                        size="sm"
                        aria-label={`Done: ${label}`}
                        loading={
                          quick.isPending &&
                          quick.variables?.activityId === slot.activityId &&
                          quick.variables.dueTime === slot.dueTime
                        }
                        onClick={() => quick.mutate(slot)}
                      >
                        <Check aria-hidden />
                        Done
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Record details: ${label}`}
                        onClick={() => setRecording(slot)}
                      >
                        Details
                      </Button>
                    </>
                  )}
                  {slot.record && mayCorrect(slot.record) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Correct: ${label}`}
                      onClick={() => setCorrecting(slot.record)}
                    >
                      Correct
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {person.unscheduled.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Other care</h3>
          <ul aria-label={`Other care for ${name}`} className="divide-y">
            {person.unscheduled.map((record) => (
              <li key={record.id} className="py-2">
                <p className="text-sm">
                  {record.title} · {humanise(record.outcome)}
                </p>
                <RecordNote record={record} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {checklist.open && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Record other care for ${name}`}
            onClick={() => setAdding('care')}
          >
            <Plus aria-hidden />
            Other care
          </Button>
        )}
        {can('observations.create') && (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Add observation for ${name}`}
            onClick={() => setAdding('observation')}
          >
            <Plus aria-hidden />
            Observation
          </Button>
        )}
      </div>
      {recording && (
        <RecordSlotDialog
          residentId={id}
          name={name}
          date={checklist.date}
          slot={recording}
          onClose={close}
        />
      )}
      {correcting && (
        <CorrectRecordDialog record={correcting} onClose={() => setCorrecting(null)} />
      )}
      {adding === 'care' && (
        <RecordOtherDialog
          residentId={id}
          name={name}
          date={checklist.date}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'observation' && (
        <ObservationDialog residentId={id} name={name} onClose={() => setAdding(null)} />
      )}
    </Card>
  );
}

function DailyCare() {
  const [date, setDate] = useState('');
  const checklist = useQuery({
    queryKey: ['care', 'checklist', date],
    queryFn: ({ signal }) =>
      getData<Checklist>(`/care/checklist${date ? `?date=${date}` : ''}`, signal),
    refetchInterval: 60_000,
  });
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle title="Daily care" description="Scheduled care and what has been recorded." />
        <TextField
          label="Date"
          type="date"
          className="w-44"
          value={date || (checklist.data?.today ?? '')}
          max={checklist.data?.today}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>
      <Loaded query={checklist}>
        {(data) => (
          <>
            {!data.open && data.date !== data.today && (
              <Alert>This day is read-only for your role.</Alert>
            )}
            {data.residents.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No residents to show"
                description="Residents appear here once they are admitted and, for caregivers, assigned to you."
              />
            ) : (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {data.residents.map((person) => (
                  <ResidentCard key={person.resident.id} person={person} checklist={data} />
                ))}
              </div>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function DailyCarePage() {
  return (
    <RequireAccess anyOf={['daily_care.read']}>
      <DailyCare />
    </RequireAccess>
  );
}
