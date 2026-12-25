'use client';

import type { AppointmentEntry } from '@carenest/types';
import { Badge } from '@carenest/ui';
import {
  APPOINTMENT_CATEGORIES,
  APPOINTMENT_STATUSES,
  createAppointmentSchema,
  REMINDER_MINUTES,
  updateAppointmentSchema,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { AvailabilityCheck } from '@/features/schedule/booking-availability';
import { useUser } from '@/features/auth/session';
import { type ResidentRef, State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { humanise } from '@/lib/format';
import { mirror, useOwnFacility, useScheduleOptions } from './shared';

const REMINDER_LABELS: Record<number, string> = {
  30: '30 minutes before',
  60: '1 hour before',
  120: '2 hours before',
  1440: '1 day before',
};

const shape = {
  facilityId: z.string({ error: 'Choose a facility' }).min(1, 'Choose a facility').optional(),
  residentId: z.string().nullable().optional(),
  category: z.string(),
  title: z.string(),
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  location: z.string(),
  attendeeIds: z.array(z.string()),
  transportRequired: z.boolean(),
  transportNote: z.string(),
  remindMinutes: z.string().nullable(),
  notes: z.string(),
};

/** Books a new appointment, or changes and reschedules an existing one. */
export function AppointmentDialog({
  appointment,
  residentId,
  onClose,
}: {
  appointment?: AppointmentEntry;
  residentId?: string;
  onClose: () => void;
}) {
  const save = useSave();
  const options = useScheduleOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, staff, residents } = options.data;
  const fixed = residents.find((r) => r.id === residentId);
  const placeOf = (values: Record<string, unknown>) =>
    appointment?.facility.id ?? (values.facilityId as string | null);
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    remindMinutes: values.remindMinutes ?? '',
  });
  const fields: FieldConfig[] = [
    ...(appointment
      ? []
      : ([
          {
            name: 'facilityId',
            label: 'Facility',
            type: 'select',
            placeholder: 'Choose a facility',
            options: facilities.map((f) => ({ value: f.id, label: f.name })),
            resets: ['residentId'],
          },
          {
            name: 'residentId',
            label: 'Resident',
            type: 'select',
            placeholder: 'No resident (staff meeting)',
            options: (values) =>
              residents
                .filter((r) => r.facilityId === values.facilityId)
                .map((r) => ({ value: r.id, label: r.name })),
          },
        ] satisfies FieldConfig[])),
    {
      name: 'category',
      label: 'Kind of appointment',
      type: 'select',
      options: choices(APPOINTMENT_CATEGORIES),
    },
    { name: 'title', label: 'Title' },
    { name: 'date', label: 'Date', type: 'date' },
    { name: 'startTime', label: 'Starts', type: 'time' },
    { name: 'endTime', label: 'Ends', type: 'time' },
    { name: 'location', label: 'Location' },
    {
      name: 'attendeeIds',
      label: 'Staff attending',
      type: 'checks',
      options: (values) =>
        staff
          .filter((p) => p.facilityId === null || p.facilityId === placeOf(values))
          .map((p) => ({ value: p.id, label: p.name })),
    },
    {
      name: 'transportRequired',
      label: 'Transport needed',
      type: 'boolean',
      options: [
        { value: 'false', label: 'No' },
        { value: 'true', label: 'Yes' },
      ],
    },
    {
      name: 'transportNote',
      label: 'Transport details',
      hidden: (values) => values.transportRequired !== true,
    },
    {
      name: 'remindMinutes',
      label: 'Show in reminders',
      type: 'select',
      placeholder: 'On the day before',
      options: REMINDER_MINUTES.map((value) => ({
        value: String(value),
        label: REMINDER_LABELS[value]!,
      })),
    },
    { name: 'notes', label: 'Notes', type: 'textarea' },
    ...(appointment
      ? [
          {
            name: 'reason',
            label: 'Reason, if the time changes',
            type: 'textarea' as const,
          },
        ]
      : []),
  ];
  const values = {
    category: appointment?.category ?? 'MEDICAL',
    title: appointment?.title ?? '',
    date: appointment?.date ?? today(),
    startTime: appointment?.startTime ?? '10:00',
    endTime: appointment?.endTime ?? '10:30',
    location: appointment?.location ?? '',
    attendeeIds: appointment?.attendees.map((a) => a.id) ?? [],
    transportRequired: appointment?.transportRequired ?? false,
    transportNote: appointment?.transportNote ?? '',
    remindMinutes: appointment?.remindMinutes ? String(appointment.remindMinutes) : null,
    notes: appointment?.notes ?? '',
  };
  if (appointment) {
    const edit: Omit<typeof shape, 'facilityId' | 'residentId'> & Partial<typeof shape> = {
      ...shape,
    };
    delete edit.facilityId;
    delete edit.residentId;
    return (
      <EntityDialog
        title="Change appointment"
        description={appointment.resident?.name}
        submitLabel="Save appointment"
        schema={z
          .object({ ...edit, reason: z.string(), version: z.number() })
          .superRefine((input, context) => {
            mirror(updateAppointmentSchema, toBody(input), context);
            const moved = (['date', 'startTime', 'endTime'] as const).some(
              (key) => input[key] !== appointment[key],
            );
            if (moved && !input.reason.trim()) {
              context.addIssue({
                code: 'custom',
                path: ['reason'],
                message: 'Say why it is rescheduled.',
              });
            }
          })}
        fields={fields}
        defaults={{ ...values, reason: '', version: appointment.version }}
        onSubmit={(input) =>
          save(
            'PUT',
            `/appointments/${appointment.id}`,
            toBody(input as Record<string, unknown>),
            'Appointment saved.',
          )
        }
        onClose={onClose}
      />
    );
  }
  return (
    <EntityDialog
      title="New appointment"
      description="Times are the facility’s local time."
      submitLabel="Book appointment"
      schema={z
        .object(shape)
        .superRefine((input, context) => mirror(createAppointmentSchema, toBody(input), context))}
      fields={fields}
      defaults={{
        ...values,
        facilityId:
          fixed?.facilityId ?? own ?? (facilities.length === 1 ? facilities[0]!.id : null),
        residentId: residentId ?? null,
      }}
      onSubmit={(input) =>
        save(
          'POST',
          '/appointments',
          toBody(input as Record<string, unknown>),
          'Appointment booked.',
        )
      }
      onClose={onClose}
    />
  );
}

export function AppointmentsList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can, href } = useUser();
  const [when, setWhen] = useState('upcoming');
  const [status, setStatus] = useState('');
  const [booking, setBooking] = useState(false);
  const books = can('appointments.manage') || can('schedule.manage');
  return (
    <>
      <ResourceList<AppointmentEntry>
        title="Appointments"
        headingLevel={headingLevel}
        path="appointments"
        searchLabel="Search by title"
        filters={{ when, status, residentId: resident?.id }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="When"
              value={when}
              onChange={setWhen}
              all="All dates"
              options={[
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'past', label: 'Past' },
              ]}
            />
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(APPOINTMENT_STATUSES)}
            />
          </div>
        }
        create={
          books && resident?.open !== false
            ? { label: 'New appointment', onClick: () => setBooking(true) }
            : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('appointments')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.title}
              </Link>
              <p className="text-muted-foreground">
                {formatDay(item.date)} {item.startTime} to {item.endTime} ·{' '}
                {humanise(item.category)}
                {!resident && item.resident && ` · ${item.resident.name}`}
                {item.location && ` · ${item.location}`} · {item.facility.name}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {item.transportRequired && <Badge tone="warning">Transport needed</Badge>}
              <State value={item.status} />
            </span>
          </div>
        )}
      />
      {books && !resident && <AvailabilityCheck />}
      {booking && <AppointmentDialog residentId={resident?.id} onClose={() => setBooking(false)} />}
    </>
  );
}
