'use client';

import type { AttendanceMonth, AttendanceRecord } from '@carenest/types';
import { Badge, Button, TextField } from '@carenest/ui';
import { correctAttendanceSchema, createAttendanceSchema } from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { localNow, toInstant } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { FilterSelect, formatDay, today } from '@/features/residents/shared';
import { mirror } from '@/features/schedule/shared';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { toLocalInput, useEmployeeField } from './shared';

const shape = {
  employeeId: z.string().nullable().optional(),
  workDate: z.string(),
  clockIn: z.string(),
  clockOut: z.string(),
  note: z.string(),
};
const toBody = (values: Record<string, unknown>) => ({
  ...values,
  clockIn: values.clockIn ? toInstant(values.clockIn as string) : '',
  clockOut: values.clockOut ? toInstant(values.clockOut as string) : '',
});

function AttendanceDialog({
  employeeId,
  correcting,
  onClose,
}: {
  employeeId?: string;
  correcting?: AttendanceRecord;
  onClose: () => void;
}) {
  const save = useSave();
  const employee = useEmployeeField(correcting?.employee.id ?? employeeId);
  const [now] = useState(localNow);
  if (!employee.ready) return null;
  const schema = correcting
    ? z
        .object({ ...shape, employeeId: z.never().optional(), voided: z.boolean() })
        .superRefine((values, context) => mirror(correctAttendanceSchema, toBody(values), context))
    : z
        .object(shape)
        .superRefine((values, context) => mirror(createAttendanceSchema, toBody(values), context));
  return (
    <EntityDialog
      title={correcting ? 'Correct attendance' : 'Add attendance'}
      description={correcting ? 'The earlier entry is kept.' : undefined}
      submitLabel="Save entry"
      schema={schema}
      fields={[
        ...(correcting ? [] : employee.field),
        { name: 'workDate', label: 'Work day', type: 'date' },
        { name: 'clockIn', label: 'Clocked in', type: 'datetime-local' },
        { name: 'clockOut', label: 'Clocked out', type: 'datetime-local' },
        { name: 'note', label: 'Reason', type: 'textarea' },
        ...(correcting
          ? [
              {
                name: 'voided',
                label: 'Cancel this entry entirely',
                type: 'boolean' as const,
                options: [
                  { value: 'false', label: 'No' },
                  { value: 'true', label: 'Yes' },
                ],
              },
            ]
          : []),
      ]}
      defaults={{
        ...(correcting ? {} : employee.defaults),
        workDate: correcting?.workDate ?? today(),
        clockIn: correcting ? toLocalInput(correcting.clockIn) : now,
        clockOut: correcting?.clockOut ? toLocalInput(correcting.clockOut) : '',
        note: '',
        ...(correcting ? { voided: false } : {}),
      }}
      onSubmit={(values) =>
        save(
          'POST',
          correcting ? `/hr/attendance/${correcting.id}/corrections` : '/hr/attendance',
          toBody(values as Record<string, unknown>),
          'Attendance saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function AttendanceList({
  employeeId,
  headingLevel,
  title = 'Attendance',
}: {
  employeeId?: string;
  headingLevel?: 'h1' | 'h2';
  title?: string;
}) {
  const { can } = useUser();
  const [open, setOpen] = useState('');
  const [dialog, setDialog] = useState<'new' | AttendanceRecord | null>(null);
  const manages = can('attendance.manage');
  const save = useSave();
  const approve = useMutation({
    mutationFn: (id: string) =>
      save('POST', '/hr/attendance/approvals', { ids: [id] }, 'Attendance approved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <>
      <ResourceList<AttendanceRecord>
        title={title}
        headingLevel={headingLevel}
        path="hr/attendance"
        searchLabel="Search by name"
        filters={{ employeeId, open }}
        filterControls={
          <FilterSelect
            label="Entries"
            value={open}
            onChange={setOpen}
            all="All entries"
            options={[{ value: 'true', label: 'Still clocked in' }]}
          />
        }
        create={manages ? { label: 'Add entry', onClick: () => setDialog('new') } : undefined}
        renderItem={(item) => (
          <article className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {employeeId ? formatDay(item.workDate) : item.employee.name}
              </p>
              <p className="text-muted-foreground">
                {!employeeId && `${formatDay(item.workDate)} · `}
                {formatDateTime(item.clockIn)} to{' '}
                {item.clockOut ? formatDateTime(item.clockOut) : 'now'}
                {item.hours !== null && ` · ${item.hours} hours`}
                {item.note && ` · ${item.note}`}
              </p>
            </div>
            <span className="flex flex-wrap items-center gap-2">
              {item.source === 'MANUAL' && <Badge>Entered by HR</Badge>}
              {item.corrected && <Badge tone="warning">Corrected</Badge>}
              {item.voided && <Badge tone="danger">Cancelled</Badge>}
              {item.approved && <Badge tone="success">Approved by {item.approved.by}</Badge>}
              {manages && !item.approved && !item.voided && item.clockOut && (
                <Button
                  size="sm"
                  aria-label={`Approve: ${item.employee.name}, ${formatDateTime(item.clockIn)}`}
                  disabled={approve.isPending}
                  onClick={() => approve.mutate(item.id)}
                >
                  Approve
                </Button>
              )}
              {manages && (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Correct: ${item.employee.name}, ${formatDateTime(item.clockIn)}`}
                  onClick={() => setDialog(item)}
                >
                  Correct
                </Button>
              )}
            </span>
          </article>
        )}
      />
      {dialog && (
        <AttendanceDialog
          employeeId={employeeId}
          correcting={dialog === 'new' ? undefined : dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

/** A month of each person's time, set against the shifts they were rostered for. */
export function AttendanceMonths() {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  return (
    <ResourceList<AttendanceMonth>
      title="Monthly summary"
      headingLevel="h2"
      path="hr/attendance/months"
      searchLabel="Search by name"
      filters={{ month }}
      filterControls={
        <TextField
          label="Month"
          type="month"
          value={month}
          onChange={(event) => setMonth(event.target.value || today().slice(0, 7))}
        />
      }
      renderItem={(item) => (
        <article className="grid w-full gap-1 text-sm">
          <p className="font-medium">{item.employee.name}</p>
          <p className="text-muted-foreground">
            {item.daysWorked} days worked · {item.hours} hours · {item.unapproved} waiting for
            approval
          </p>
          <p>
            {item.rosteredShifts} rostered shifts · {item.lateArrivals} late ({item.lateMinutes}{' '}
            min) · {item.earlyDepartures} left early ({item.earlyMinutes} min) · {item.absences}{' '}
            absent · {item.overtimeMinutes} min beyond shifts
          </p>
        </article>
      )}
    />
  );
}
