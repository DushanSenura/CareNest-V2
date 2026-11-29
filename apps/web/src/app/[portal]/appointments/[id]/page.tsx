'use client';

import type { AppointmentDetail } from '@carenest/types';
import { Button } from '@carenest/ui';
import { closeAppointmentSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentLink, State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { AppointmentDialog } from '@/features/schedule/appointments';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

type Closing = 'COMPLETED' | 'MISSED' | 'CANCELLED';
const TITLES: Record<Closing, string> = {
  COMPLETED: 'Mark as completed',
  MISSED: 'Mark as missed',
  CANCELLED: 'Cancel appointment',
};

function Appointment({ item }: { item: AppointmentDetail }) {
  const save = useSave();
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState<Closing | null>(null);
  // Fixed when the page opens; the server decides in any case.
  const [now] = useState(() => Date.now());
  const open = item.status === 'SCHEDULED' && item.mayManage;
  const started = Date.parse(item.startsAt) <= now;
  const action = (label: string, onClick: () => void) => (
    <Button variant="secondary" onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={item.title} description={humanise(item.category)} />
        <State value={item.status} />
      </div>
      {open && (
        <div className="flex flex-wrap gap-2">
          {action('Change or reschedule', () => setEditing(true))}
          {started && action('Completed', () => setClosing('COMPLETED'))}
          {started && action('Missed', () => setClosing('MISSED'))}
          {action('Cancel appointment', () => setClosing('CANCELLED'))}
        </div>
      )}
      <Panel title="Details">
        {item.resident && (
          <p className="mb-3 text-sm">
            <ResidentLink resident={item.resident} />
          </p>
        )}
        <Facts
          items={[
            ['When', `${formatDay(item.date)} ${item.startTime} to ${item.endTime}`],
            ['Time zone', item.timezone],
            ['Facility', item.facility.name],
            ['Location', item.location],
            ['Attending', item.attendees.map((a) => a.name).join(', ')],
            ['Transport', item.transportRequired ? (item.transportNote ?? 'Needed') : 'Not needed'],
            ['Notes', item.notes],
            ...(item.outcome ? [['Outcome', item.outcome] as [string, string]] : []),
          ]}
        />
      </Panel>
      <Panel title="History">
        <ol aria-label="Appointment history" className="divide-y text-sm">
          {item.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.kind)}</p>
              {event.note && <p>{event.note}</p>}
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>
      {editing && <AppointmentDialog appointment={item} onClose={() => setEditing(false)} />}
      {closing && (
        <EntityDialog
          title={TITLES[closing]}
          submitLabel="Confirm"
          schema={closeAppointmentSchema}
          fields={[
            {
              name: 'note',
              label: closing === 'CANCELLED' ? 'Reason' : 'Outcome',
              type: 'textarea',
            },
          ]}
          defaults={{ status: closing, note: '', version: item.version }}
          onSubmit={(body) =>
            save('POST', `/appointments/${item.id}/closure`, body, 'Appointment updated.')
          }
          onClose={() => setClosing(null)}
        />
      )}
    </>
  );
}

function AppointmentView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const appointment = useQuery({
    queryKey: ['appointments', id],
    queryFn: ({ signal }) => getData<AppointmentDetail>(`/appointments/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('appointments')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All appointments
      </Link>
      <Loaded query={appointment}>{(data) => <Appointment item={data} />}</Loaded>
    </div>
  );
}

export default function AppointmentPage() {
  return (
    <RequireAccess anyOf={['schedule.read', 'schedule.manage', 'appointments.manage']}>
      <AppointmentView />
    </RequireAccess>
  );
}
