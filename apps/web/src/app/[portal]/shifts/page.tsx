'use client';

import type {
  AvailabilityEntry,
  Roster,
  ShiftEntry,
  ShiftSwapEntry,
  WorkloadEntry,
} from '@carenest/types';
import { Alert, Badge, Button, Card, EmptyState, SelectField } from '@carenest/ui';
import {
  availabilitySchema,
  AVAILABILITY_KINDS,
  cancelShiftSchema,
  createShiftPatternSchema,
  createShiftsSchema,
  decideSwapSchema,
  requestSwapSchema,
  SHIFT_KINDS,
  updateShiftPatternSchema,
  updateShiftSchema,
} from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, formatDay, today } from '@/features/residents/shared';
import {
  addDaysTo,
  longDay,
  mirror,
  useOwnFacility,
  useScheduleOptions,
  WEEKDAY_NAMES,
  weekStart,
} from '@/features/schedule/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { humanise } from '@/lib/format';

const YES_NO = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

const rosterShape = z.object({
  facilityId: z.string({ error: 'Choose a facility' }).min(1, 'Choose a facility'),
  patternId: z.string().nullable(),
  startTime: z.string(),
  endTime: z.string(),
  from: z.string(),
  until: z.string(),
  weekdays: z.array(z.string()),
  userIds: z.array(z.string()),
  note: z.string(),
  overrideAvailability: z.boolean(),
});
type RosterValues = z.output<typeof rosterShape>;

function NewShifts({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const options = useScheduleOptions();
  const own = useOwnFacility();
  const [skipped, setSkipped] = useState<string[] | null>(null);
  if (!options.data) return null;
  const { facilities, staff, patterns } = options.data;
  const facilityId = own ?? (facilities.length === 1 ? facilities[0]!.id : null);
  // Choosing a pattern supplies its times.
  const toBody = (values: RosterValues) => {
    const pattern = patterns.find((p) => p.id === values.patternId);
    return {
      ...values,
      startTime: pattern?.startTime ?? values.startTime,
      endTime: pattern?.endTime ?? values.endTime,
      weekdays: values.weekdays.map(Number),
    };
  };
  if (skipped) {
    return (
      <EntityDialog
        key="skipped"
        title="Some shifts were not created"
        description={skipped.join(' ')}
        submitLabel="Close roster form"
        schema={z.object({})}
        fields={[]}
        defaults={{}}
        onSubmit={async () => undefined}
        onClose={onClose}
      />
    );
  }
  return (
    <EntityDialog
      title="Roster shifts"
      description="Anyone already rostered, on approved leave or unavailable is skipped and listed."
      submitLabel="Create shifts"
      schema={rosterShape.superRefine((values, context) =>
        mirror(createShiftsSchema, toBody(values), context),
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
          resets: ['patternId'],
        },
        {
          name: 'patternId',
          label: 'Shift pattern',
          type: 'select',
          placeholder: 'Custom times',
          options: (values) =>
            patterns
              .filter((p) => p.active && p.facility.id === values.facilityId)
              .map((p) => ({
                value: p.id,
                label: `${p.name}, ${p.startTime} to ${p.endTime}`,
              })),
        },
        {
          name: 'startTime',
          label: 'Start time',
          type: 'time',
          hidden: (values) => !!values.patternId,
        },
        {
          name: 'endTime',
          label: 'End time',
          type: 'time',
          hint: 'An earlier end means the next day.',
          hidden: (values) => !!values.patternId,
        },
        { name: 'from', label: 'First day', type: 'date' },
        { name: 'until', label: 'Repeat until', type: 'date' },
        {
          name: 'weekdays',
          label: 'Days',
          type: 'checks',
          options: WEEKDAY_NAMES.map((label, index) => ({ value: String(index + 1), label })),
        },
        {
          name: 'userIds',
          label: 'Staff (leave empty for an open shift)',
          type: 'checks',
          options: (values) =>
            staff
              .filter((p) => p.facilityId === null || p.facilityId === values.facilityId)
              .map((p) => ({ value: p.id, label: p.name })),
        },
        { name: 'note', label: 'Note' },
        {
          name: 'overrideAvailability',
          label: 'Roster even if marked unavailable',
          type: 'boolean',
          options: YES_NO,
        },
      ]}
      defaults={{
        facilityId,
        patternId: null,
        startTime: '07:00',
        endTime: '15:00',
        from: today(),
        until: today(),
        weekdays: ['1', '2', '3', '4', '5', '6', '7'],
        userIds: [],
        note: '',
        overrideAvailability: false,
      }}
      onSubmit={async (raw) => {
        const result = await send<{
          created: number;
          skipped: { date: string; user: string | null; reason: string }[];
        }>('POST', '/schedule/shifts', toBody(raw as RosterValues));
        toast.success(`${result.created} shift(s) created.`);
        await queryClient.invalidateQueries({ queryKey: ['schedule'] });
        if (result.skipped.length) {
          setSkipped(result.skipped.map((s) => `${s.user}, ${formatDay(s.date)}: ${s.reason}`));
          // Keeps this component open to show what was skipped.
          throw new Error('Some shifts were skipped.');
        }
      }}
      onClose={onClose}
    />
  );
}

function EditShift({ shift, onClose }: { shift: ShiftEntry; onClose: () => void }) {
  const save = useSave();
  const options = useScheduleOptions();
  if (!options.data) return null;
  return (
    <EntityDialog
      title="Change shift"
      description={`${longDay(shift.date)} · ${shift.facility.name}`}
      submitLabel="Save shift"
      schema={updateShiftSchema}
      fields={[
        {
          name: 'userId',
          label: 'Staff member',
          type: 'select',
          placeholder: 'Open shift',
          options: options.data.staff
            .filter((p) => p.facilityId === null || p.facilityId === shift.facility.id)
            .map((p) => ({ value: p.id, label: p.name })),
        },
        { name: 'startTime', label: 'Start time', type: 'time' },
        { name: 'endTime', label: 'End time', type: 'time' },
        { name: 'note', label: 'Note' },
        {
          name: 'overrideAvailability',
          label: 'Roster even if marked unavailable',
          type: 'boolean',
          options: YES_NO,
        },
      ]}
      defaults={{
        userId: shift.user?.id ?? null,
        startTime: shift.startTime,
        endTime: shift.endTime,
        note: shift.note ?? '',
        overrideAvailability: false,
        version: shift.version,
      }}
      onSubmit={(body) => save('PUT', `/schedule/shifts/${shift.id}`, body, 'Shift saved.')}
      onClose={onClose}
    />
  );
}

function Patterns() {
  const save = useSave();
  const options = useScheduleOptions();
  const own = useOwnFacility();
  const [editing, setEditing] = useState<string | null>(null);
  if (!options.data) return null;
  const { facilities, patterns } = options.data;
  const current = patterns.find((p) => p.id === editing);
  const fields = [
    { name: 'name', label: 'Name' },
    { name: 'kind', label: 'Type', type: 'select' as const, options: choices(SHIFT_KINDS) },
    { name: 'startTime', label: 'Start time', type: 'time' as const },
    { name: 'endTime', label: 'End time', type: 'time' as const },
    { name: 'requiredStaff', label: 'Staff needed each day', type: 'number' as const },
  ];
  return (
    <Panel
      title="Shift patterns"
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          New pattern
        </Button>
      }
    >
      {patterns.length === 0 ? (
        <EmptyState title="No shift patterns yet" />
      ) : (
        <ul aria-label="Shift patterns" className="divide-y text-sm">
          {patterns.map((pattern) => (
            <li key={pattern.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <p>
                <span className="font-medium">{pattern.name}</span> · {pattern.startTime} to{' '}
                {pattern.endTime} · needs {pattern.requiredStaff} · {pattern.facility.name}
              </p>
              <span className="flex items-center gap-2">
                {!pattern.active && <Badge>Not in use</Badge>}
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Edit pattern: ${pattern.name}, ${pattern.facility.name}`}
                  onClick={() => setEditing(pattern.id)}
                >
                  Edit
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing === 'new' && (
        <EntityDialog
          title="New shift pattern"
          submitLabel="Save pattern"
          schema={createShiftPatternSchema}
          fields={[
            {
              name: 'facilityId',
              label: 'Facility',
              type: 'select',
              placeholder: 'Choose a facility',
              options: facilities.map((f) => ({ value: f.id, label: f.name })),
            },
            ...fields,
          ]}
          defaults={{
            facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
            name: '',
            kind: 'MORNING',
            startTime: '07:00',
            endTime: '15:00',
            requiredStaff: 1,
          }}
          onSubmit={(body) => save('POST', '/schedule/patterns', body, 'Pattern saved.')}
          onClose={() => setEditing(null)}
        />
      )}
      {current && (
        <EntityDialog
          title="Edit shift pattern"
          submitLabel="Save pattern"
          schema={updateShiftPatternSchema}
          fields={[
            ...fields,
            { name: 'active', label: 'In use', type: 'boolean', options: YES_NO },
          ]}
          defaults={{
            name: current.name,
            kind: current.kind,
            startTime: current.startTime,
            endTime: current.endTime,
            requiredStaff: current.requiredStaff,
            active: current.active,
            version: current.version,
          }}
          onSubmit={(body) =>
            save('PATCH', `/schedule/patterns/${current.id}`, body, 'Pattern saved.')
          }
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  );
}

function Availability() {
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const entries = useQuery({
    queryKey: ['schedule', 'availability'],
    queryFn: ({ signal }) => getData<AvailabilityEntry[]>('/schedule/availability', signal),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      save('DELETE', `/schedule/availability/${id}`, undefined, 'Removed.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel
      title="Availability"
      action={
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Add availability
        </Button>
      }
    >
      <Loaded query={entries}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing recorded" />
          ) : (
            <ul aria-label="Availability" className="divide-y text-sm">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <p>
                    <span className="font-medium">{item.user.name}</span> · {humanise(item.kind)} ·{' '}
                    {formatDay(item.startsOn)} to {formatDay(item.endsOn)}
                    {item.note && ` · ${item.note}`}
                  </p>
                  {item.mine && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Remove availability from ${formatDay(item.startsOn)}`}
                      onClick={() => remove.mutate(item.id)}
                    >
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {adding && (
        <EntityDialog
          title="My availability"
          submitLabel="Save availability"
          schema={availabilitySchema}
          fields={[
            { name: 'kind', label: 'Kind', type: 'select', options: choices(AVAILABILITY_KINDS) },
            { name: 'startsOn', label: 'From', type: 'date' },
            { name: 'endsOn', label: 'To', type: 'date' },
            { name: 'note', label: 'Note' },
          ]}
          defaults={{ kind: 'UNAVAILABLE', startsOn: today(), endsOn: today(), note: '' }}
          onSubmit={(body) => save('POST', '/schedule/availability', body, 'Availability saved.')}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

function Swaps() {
  const save = useSave();
  const [deciding, setDeciding] = useState<{ swap: ShiftSwapEntry; approve: boolean } | null>(null);
  const swaps = useQuery({
    queryKey: ['schedule', 'swaps'],
    queryFn: ({ signal }) => getData<ShiftSwapEntry[]>('/schedule/swaps', signal),
  });
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) =>
      save('POST', path, body, 'Swap updated.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel title="Shift swaps">
      <Loaded query={swaps}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No swaps" />
          ) : (
            <ul aria-label="Shift swaps" className="divide-y text-sm">
              {items.map((swap) => {
                const label = `${swap.from.name} to ${swap.to.name}, ${formatDay(swap.shift.date)}`;
                const base = `/schedule/swaps/${swap.id}`;
                return (
                  <li key={swap.id} className="grid gap-1.5 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{label}</p>
                      <State value={swap.status} />
                    </div>
                    <p className="text-muted-foreground">
                      {swap.shift.startTime} to {swap.shift.endTime} · {swap.shift.facility}
                      {swap.note && ` · ${swap.note}`}
                      {swap.decisionNote && ` · ${swap.decisionNote}`}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {swap.can.answer && (
                        <>
                          <Button
                            size="sm"
                            aria-label={`Accept: ${label}`}
                            onClick={() =>
                              act.mutate({ path: `${base}/answer`, body: { accept: true } })
                            }
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Decline: ${label}`}
                            onClick={() =>
                              act.mutate({ path: `${base}/answer`, body: { accept: false } })
                            }
                          >
                            Decline
                          </Button>
                        </>
                      )}
                      {swap.can.decide && (
                        <>
                          <Button
                            size="sm"
                            aria-label={`Approve: ${label}`}
                            onClick={() => setDeciding({ swap, approve: true })}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Refuse: ${label}`}
                            onClick={() => setDeciding({ swap, approve: false })}
                          >
                            Refuse
                          </Button>
                        </>
                      )}
                      {swap.can.cancel && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Withdraw: ${label}`}
                          onClick={() => act.mutate({ path: `${base}/withdrawal` })}
                        >
                          Withdraw
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loaded>
      {deciding && (
        <EntityDialog
          title={deciding.approve ? 'Approve swap' : 'Refuse swap'}
          submitLabel="Confirm"
          schema={decideSwapSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ approve: deciding.approve, note: '' }}
          onSubmit={(body) =>
            save('POST', `/schedule/swaps/${deciding.swap.id}/decision`, body, 'Swap decided.')
          }
          onClose={() => setDeciding(null)}
        />
      )}
    </Panel>
  );
}

/** The first day of the month a number of months from the given one. */
const addMonth = (day: string, count: number) => {
  const [year, month] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 10);
};

function Workload({ from, to }: { from: string; to: string }) {
  const workload = useQuery({
    queryKey: ['schedule', 'workload', from, to],
    queryFn: ({ signal }) =>
      getData<WorkloadEntry[]>(`/schedule/workload?from=${from}&to=${to}`, signal),
  });
  return (
    <Panel title="Workload">
      <Loaded query={workload}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nobody has shifts or tasks in these days" />
          ) : (
            <div
              className="max-h-80 overflow-y-auto"
              tabIndex={0}
              role="region"
              aria-label="Workload by person"
            >
              <ul aria-label="Workload" className="divide-y text-sm">
                {items.map((person) => (
                  <li key={person.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                    <span className="font-medium">{person.name}</span>
                    <span className="text-muted-foreground">
                      {person.shifts} shifts · {person.hours} hours · {person.nights} overnight ·{' '}
                      {person.openTasks} open tasks
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}

function Shifts() {
  const { can } = useUser();
  const save = useSave();
  const options = useScheduleOptions();
  const [from, setFrom] = useState(() => weekStart(today()));
  const [mine, setMine] = useState(!can('shifts.read'));
  const [dialog, setDialog] = useState<
    'new' | { kind: 'edit' | 'cancel' | 'swap'; shift: ShiftEntry } | null
  >(null);
  const close = () => setDialog(null);
  const [span, setSpan] = useState<'week' | 'month'>('week');
  const to = span === 'week' ? addDaysTo(from, 6) : addDaysTo(addMonth(from, 1), -1);
  const days: string[] = [];
  for (let day = from; day <= to; day = addDaysTo(day, 1)) days.push(day);
  const move = (step: number) =>
    setFrom(span === 'week' ? addDaysTo(from, step * 7) : addMonth(from, step));
  const show = (value: 'week' | 'month') => {
    setSpan(value);
    setFrom(value === 'week' ? weekStart(today()) : `${today().slice(0, 7)}-01`);
  };
  const manage = can('shifts.manage');
  const roster = useQuery({
    queryKey: ['schedule', 'roster', from, mine],
    queryFn: ({ signal }) =>
      getData<Roster>(`/schedule/shifts?from=${from}&to=${to}&mine=${mine}`, signal),
  });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle title="Shifts" description={`${formatDay(from)} to ${formatDay(to)}`} />
        {manage && (
          <Button onClick={() => setDialog('new')}>
            <Plus aria-hidden />
            Roster shifts
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          variant="secondary"
          size="icon"
          aria-label={`Previous ${span}`}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="secondary" onClick={() => show(span)}>
          This {span}
        </Button>
        <Button variant="secondary" size="icon" aria-label={`Next ${span}`} onClick={() => move(1)}>
          <ChevronRight aria-hidden />
        </Button>
        <SelectField
          label="Schedule length"
          className="sm:w-40 [&_label]:sr-only"
          value={span}
          onChange={(event) => show(event.target.value as 'week' | 'month')}
        >
          <option value="week">Week</option>
          <option value="month">Month</option>
        </SelectField>
        {can('shifts.read') && (
          <SelectField
            label="Whose shifts"
            className="sm:w-48 [&_label]:sr-only"
            value={mine ? 'mine' : 'all'}
            onChange={(event) => setMine(event.target.value === 'mine')}
          >
            <option value="all">Everyone</option>
            <option value="mine">Mine only</option>
          </SelectField>
        )}
      </div>
      <Loaded query={roster}>
        {(data) => (
          <>
            {data.coverage.length > 0 && (
              <Alert>
                <p className="font-medium">Coverage warnings</p>
                <ul aria-label="Coverage warnings">
                  {data.coverage.slice(0, 10).map((warning) => (
                    <li key={`${warning.date}:${warning.pattern}:${warning.facility.id}`}>
                      {formatDay(warning.date)} · {warning.pattern}: {warning.assigned} of{' '}
                      {warning.required} rostered
                    </li>
                  ))}
                </ul>
                {data.coverage.length > 10 && <p>And {data.coverage.length - 10} more.</p>}
              </Alert>
            )}
            <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
              {days.map((day) => {
                const shifts = data.shifts.filter((shift) => shift.date === day);
                return (
                  <Card key={day} className="grid gap-2 p-3">
                    <h2 className="font-semibold">{longDay(day)}</h2>
                    {shifts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No shifts.</p>
                    ) : (
                      <ul aria-label={`Shifts on ${longDay(day)}`} className="divide-y text-sm">
                        {shifts.map((shift) => {
                          const label = `${shift.user?.name ?? 'Open shift'}, ${shift.startTime} on ${formatDay(day)}`;
                          const future = day >= today();
                          return (
                            <li key={shift.id} className="grid gap-1 py-2">
                              <p className="font-medium">
                                {shift.startTime} to {shift.endTime}
                                {shift.overnight && ' (next day)'}
                              </p>
                              <p>{shift.user?.name ?? <Badge tone="warning">Open shift</Badge>}</p>
                              <p className="text-muted-foreground">
                                {[shift.pattern?.name, shift.facility.name, shift.note]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                              {shift.swap && (
                                <p className="text-muted-foreground">
                                  Swap with {shift.swap.to} waiting
                                </p>
                              )}
                              {future && (
                                <div className="flex flex-wrap gap-2">
                                  {manage && (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        aria-label={`Change shift: ${label}`}
                                        onClick={() => setDialog({ kind: 'edit', shift })}
                                      >
                                        Change
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Cancel shift: ${label}`}
                                        onClick={() => setDialog({ kind: 'cancel', shift })}
                                      >
                                        Cancel
                                      </Button>
                                    </>
                                  )}
                                  {shift.mine && !shift.swap && (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      aria-label={`Offer swap: ${label}`}
                                      onClick={() => setDialog({ kind: 'swap', shift })}
                                    >
                                      Offer swap
                                    </Button>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </Loaded>
      {manage && <Workload from={from} to={to} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Swaps />
        <Availability />
      </div>
      {manage && <Patterns />}
      {dialog === 'new' && <NewShifts onClose={close} />}
      {dialog && dialog !== 'new' && dialog.kind === 'edit' && (
        <EditShift shift={dialog.shift} onClose={close} />
      )}
      {dialog && dialog !== 'new' && dialog.kind === 'cancel' && (
        <EntityDialog
          title="Cancel shift"
          description={`${longDay(dialog.shift.date)} ${dialog.shift.startTime}`}
          submitLabel="Cancel the shift"
          schema={cancelShiftSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: dialog.shift.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/schedule/shifts/${dialog.shift.id}/cancellation`,
              body,
              'Shift cancelled.',
            )
          }
          onClose={close}
        />
      )}
      {dialog && dialog !== 'new' && dialog.kind === 'swap' && options.data && (
        <EntityDialog
          title="Offer this shift to a colleague"
          description="It moves only after they accept and a supervisor approves."
          submitLabel="Send offer"
          schema={requestSwapSchema}
          fields={[
            {
              name: 'toUserId',
              label: 'Colleague',
              type: 'select',
              placeholder: 'Choose a colleague',
              options: options.data.staff
                .filter(
                  (p) =>
                    p.id !== dialog.shift.user?.id &&
                    (p.facilityId === null || p.facilityId === dialog.shift.facility.id),
                )
                .map((p) => ({ value: p.id, label: p.name })),
            },
            { name: 'note', label: 'Message', type: 'textarea' },
          ]}
          defaults={{ shiftId: dialog.shift.id, toUserId: null, note: '' }}
          onSubmit={(body) => save('POST', '/schedule/swaps', body, 'Offer sent.')}
          onClose={close}
        />
      )}
    </div>
  );
}

export default function ShiftsPage() {
  return (
    <RequireAccess anyOf={['shifts.read_own', 'shifts.read']}>
      <Shifts />
    </RequireAccess>
  );
}
