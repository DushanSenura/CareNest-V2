'use client';

import type { AttendanceRecord } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { correctAttendanceSchema, createAttendanceSchema } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { localNow, toInstant } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { FilterSelect, formatDay, today } from '@/features/residents/shared';
import { mirror } from '@/features/schedule/shared';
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
}: {
  employeeId?: string;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can } = useUser();
  const [open, setOpen] = useState('');
  const [dialog, setDialog] = useState<'new' | AttendanceRecord | null>(null);
  const manages = can('attendance.manage');
  return (
    <>
      <ResourceList<AttendanceRecord>
        title="Attendance"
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
