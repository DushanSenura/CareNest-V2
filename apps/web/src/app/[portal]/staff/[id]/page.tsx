'use client';

import type { EmployeeDetail } from '@carenest/types';
import { Alert, Button, CheckboxField, EmptyState } from '@carenest/ui';
import {
  checklistItemSchema,
  contractSchema,
  EMPLOYMENT_CATEGORIES,
  employmentStatusSchema,
  probationSchema,
  SEPARATION_TYPES,
  startOffboardingSchema,
  updateEmployeeSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { Tabs, type Tab } from '@/components/navigation/tabs';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { AttendanceList } from '@/features/hr/attendance';
import { CredentialsList } from '@/features/hr/credentials';
import { employeeDefaults, employeeFields } from '@/features/hr/employee-fields';
import {
  BalancesSection,
  DocumentsSection,
  PaySection,
  ReviewsSection,
} from '@/features/hr/employee-records';
import { useHrOptions } from '@/features/hr/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

type Editing =
  | 'edit'
  | 'activate'
  | 'suspend'
  | 'offboard'
  | 'complete'
  | 'item'
  | 'contract'
  | 'confirm-probation'
  | 'extend-probation';

function EditDialog({ employee, onClose }: { employee: EmployeeDetail; onClose: () => void }) {
  const save = useSave();
  const options = useHrOptions();
  if (!options.data) return null;
  return (
    <EntityDialog
      title="Edit employee"
      submitLabel="Save changes"
      schema={updateEmployeeSchema}
      fields={employeeFields(options.data.facilities)}
      defaults={{ ...employeeDefaults(employee), version: employee.version }}
      onSubmit={(body) => save('PATCH', `/hr/employees/${employee.id}`, body, 'Saved.')}
      onClose={onClose}
    />
  );
}

function StaffPhoto({ employee, manages }: { employee: EmployeeDetail; manages: boolean }) {
  const save = useSave();
  const path = `/hr/employees/${employee.id}/photo`;
  const change = useMutation({
    mutationFn: (file: File | null) => {
      if (!file) return save('POST', `${path}/removal`, {}, 'Photograph removed.');
      const body = new FormData();
      body.append('file', file);
      return save('POST', path, body, 'Photograph saved.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  if (!employee.hasPhoto && !manages) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {employee.hasPhoto && (
        // A private file behind the session, which the image optimiser cannot fetch.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/v1${path}?v=${employee.version}-${change.submittedAt}`}
          alt={`Photograph of ${employee.user.name}`}
          className="size-24 rounded-md border object-cover"
        />
      )}
      {manages && (
        <label className="grid gap-1 font-medium">
          {employee.hasPhoto ? 'Replace photograph' : 'Add a photograph'} (PNG or JPEG)
          <input
            type="file"
            accept=".png,.jpg,.jpeg"
            className="min-h-11 font-normal"
            disabled={change.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) change.mutate(file);
              event.target.value = '';
            }}
          />
        </label>
      )}
      {manages && employee.hasPhoto && (
        <Button variant="secondary" disabled={change.isPending} onClick={() => change.mutate(null)}>
          Remove photograph
        </Button>
      )}
    </div>
  );
}

function Employee({ employee }: { employee: EmployeeDetail }) {
  const { user, can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const own = employee.user.id === user.id;
  const ended = employee.status === 'OFFBOARDED';
  const manages = can('staff.manage') && !own && !ended;
  const base = `/hr/employees/${employee.id}`;
  const { version, status } = employee;
  const details = employee.private;
  const toggle = useMutation({
    mutationFn: ({ itemId, done }: { itemId: string; done: boolean }) =>
      save('POST', `/hr/checklist/${itemId}`, { done }, 'Checklist saved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const action = (label: string, value: Editing) => (
    <Button variant="secondary" onClick={() => setEditing(value)}>
      {label}
    </Button>
  );
  const overview = (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Employment">
        <Facts
          items={[
            ['Job title', employee.jobTitle],
            ['Category', humanise(employee.category)],
            ['Facility', employee.facility.name],
            ['Branch', employee.branch?.name],
            ['Department', employee.department?.name],
            ['Roles', employee.roles.join(', ')],
            ['Email', employee.email],
            ['Started', formatDay(employee.startedOn)],
            ...(employee.endedOn
              ? [['Leaving date', formatDay(employee.endedOn)] as [string, string]]
              : []),
            ...(details?.probationConfirmedOn
              ? [
                  ['Probation confirmed', formatDay(details.probationConfirmedOn)] as [
                    string,
                    string,
                  ],
                ]
              : details?.probationEndsOn
                ? [['Probation ends', formatDay(details.probationEndsOn)] as [string, string]]
                : []),
          ]}
        />
      </Panel>
      {details && (
        <Panel title="Personal details">
          <Facts
            items={[
              ['National identity number', details.nationalId],
              ['Phone', details.phone],
              ['Home address', details.address],
              ...(details.separationType
                ? [['How it ended', humanise(details.separationType)] as [string, string]]
                : []),
              ['Emergency contact', details.emergencyContactName],
              ['Emergency contact phone', details.emergencyContactPhone],
              ...(details.endReason
                ? [['Reason for leaving', details.endReason] as [string, string]]
                : []),
            ]}
          />
        </Panel>
      )}
      {details && (
        <Panel title="Employment history" className="lg:col-span-2">
          {details.history.length === 0 ? (
            <EmptyState title="No changes recorded" />
          ) : (
            <ul aria-label="Employment history" className="divide-y text-sm">
              {details.history.map((event) => (
                <li key={event.id} className="py-2">
                  <p className="font-medium">{event.detail}</p>
                  <p className="text-muted-foreground">
                    {formatDay(event.effectiveOn)} · {event.recordedBy}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
  const checklist = details && (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {(['ONBOARDING', 'OFFBOARDING'] as const).map((phase) => {
        const items = details.checklist.filter((item) => item.phase === phase);
        if (phase === 'OFFBOARDING' && items.length === 0) return null;
        const live = status === phase && manages;
        return (
          <Panel
            key={phase}
            title={`${humanise(phase)} checklist`}
            action={
              live && (
                <Button size="sm" onClick={() => setEditing('item')}>
                  <Plus aria-hidden />
                  Add item
                </Button>
              )
            }
          >
            <ul aria-label={`${humanise(phase)} checklist`} className="grid gap-1 text-sm">
              {items.map((item) => (
                <li key={item.id}>
                  <CheckboxField
                    label={item.label}
                    // Shows the choice at once; the saved state replaces it.
                    checked={
                      toggle.isPending && toggle.variables.itemId === item.id
                        ? toggle.variables.done
                        : !!item.done
                    }
                    disabled={!live || toggle.isPending}
                    onChange={(event) =>
                      toggle.mutate({ itemId: item.id, done: event.target.checked })
                    }
                  />
                  {item.done && (
                    <p className="text-muted-foreground">
                      {item.done.by} · {formatDateTime(item.done.at)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
      <Panel
        title="Contracts"
        action={
          manages && (
            <Button size="sm" onClick={() => setEditing('contract')}>
              <Plus aria-hidden />
              Add contract
            </Button>
          )
        }
      >
        {details.contracts.length === 0 ? (
          <EmptyState title="No contracts recorded" />
        ) : (
          <ul aria-label="Contracts" className="divide-y text-sm">
            {details.contracts.map((contract) => (
              <li key={contract.id} className="py-2">
                <p className="font-medium">
                  {humanise(contract.category)} · {formatDay(contract.startsOn)}
                  {contract.endsOn && ` to ${formatDay(contract.endsOn)}`}
                </p>
                <p className="text-muted-foreground">
                  {[
                    contract.hoursPerWeek && `${contract.hoursPerWeek} hours a week`,
                    contract.reference,
                    contract.notes,
                    contract.recordedBy,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
  const tabs: (Tab | false | null)[] = [
    { key: 'overview', label: 'Overview', content: overview },
    checklist && { key: 'records', label: 'Onboarding and contracts', content: checklist },
    (can('training.manage') || can('certifications.manage')) && {
      key: 'credentials',
      label: 'Training',
      content: <CredentialsList employeeId={employee.id} headingLevel="h2" />,
    },
    can('staff_documents.manage') && {
      key: 'documents',
      label: 'Documents',
      content: <DocumentsSection employeeId={employee.id} />,
    },
    can('staff.manage') && {
      key: 'reviews',
      label: 'Reviews',
      content: <ReviewsSection employeeId={employee.id} />,
    },
    (can('attendance.read') || can('attendance.manage')) && {
      key: 'attendance',
      label: 'Attendance',
      content: <AttendanceList employeeId={employee.id} headingLevel="h2" />,
    },
    can('leave.approve') && {
      key: 'balances',
      label: 'Leave',
      content: <BalancesSection employeeId={employee.id} />,
    },
    can('payroll.read') && {
      key: 'pay',
      label: 'Pay',
      content: <PaySection employeeId={employee.id} />,
    },
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title={employee.user.name}
            description={`${employee.number} · ${employee.facility.name}`}
          />
          <State
            value={status === 'ACTIVE' ? 'ACTIVE' : 'PENDING_COLLEAGUE'}
            label={humanise(status)}
          />
        </div>
        {manages && (
          <div className="flex flex-wrap gap-2">
            {action('Edit', 'edit')}
            {(status === 'ONBOARDING' || status === 'SUSPENDED') && (
              <Button onClick={() => setEditing('activate')}>Activate</Button>
            )}
            {status === 'ACTIVE' && action('Suspend employment', 'suspend')}
            {details?.probationEndsOn && !details.probationConfirmedOn && (
              <>
                {action('Confirm probation', 'confirm-probation')}
                {action('Extend probation', 'extend-probation')}
              </>
            )}
            {status !== 'OFFBOARDING' && action('Start offboarding', 'offboard')}
            {status === 'OFFBOARDING' && (
              <Button onClick={() => setEditing('complete')}>Complete offboarding</Button>
            )}
          </div>
        )}
      </div>
      <StaffPhoto employee={employee} manages={manages} />
      {own && can('staff.manage') && (
        <Alert>This is your own record. Someone else must make changes to it.</Alert>
      )}
      <Tabs label="Employee record" tabs={tabs.filter((tab): tab is Tab => !!tab)} />
      {editing === 'edit' && <EditDialog employee={employee} onClose={close} />}
      {(editing === 'activate' || editing === 'suspend') && (
        <EntityDialog
          title={editing === 'activate' ? 'Activate employment' : 'Suspend employment'}
          description={
            editing === 'suspend'
              ? 'This does not block sign-in. Suspend the account separately if needed.'
              : 'Every onboarding item must be complete.'
          }
          submitLabel="Confirm"
          schema={employmentStatusSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{
            status: editing === 'activate' ? 'ACTIVE' : 'SUSPENDED',
            reason: '',
            version,
          }}
          onSubmit={(body) => save('POST', `${base}/status`, body, 'Status changed.')}
          onClose={close}
        />
      )}
      {(editing === 'confirm-probation' || editing === 'extend-probation') && (
        <EntityDialog
          title={editing === 'confirm-probation' ? 'Confirm probation' : 'Extend probation'}
          description={
            editing === 'confirm-probation'
              ? 'The person has passed probation. To end the employment instead, start offboarding.'
              : undefined
          }
          submitLabel="Confirm"
          schema={probationSchema}
          fields={[
            ...(editing === 'extend-probation'
              ? [{ name: 'endsOn', label: 'New end date', type: 'date' as const }]
              : []),
            { name: 'note', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{
            outcome: editing === 'confirm-probation' ? 'CONFIRMED' : 'EXTENDED',
            ...(editing === 'extend-probation' ? { endsOn: '' } : {}),
            note: '',
            version,
          }}
          onSubmit={(body) => save('POST', `${base}/probation`, body, 'Probation updated.')}
          onClose={close}
        />
      )}
      {editing === 'offboard' && (
        <EntityDialog
          title="Start offboarding"
          description="Shifts after the leaving date become open, later leave is cancelled and unfinished tasks are unassigned."
          submitLabel="Start offboarding"
          schema={startOffboardingSchema}
          fields={[
            { name: 'endedOn', label: 'Leaving date', type: 'date' },
            {
              name: 'separationType',
              label: 'How it ends',
              type: 'select',
              options: choices(SEPARATION_TYPES),
            },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ endedOn: today(), separationType: 'RESIGNATION', reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/offboarding`, body, 'Offboarding started.')}
          onClose={close}
        />
      )}
      {editing === 'complete' && (
        <ConfirmDialog
          title="Complete offboarding?"
          description="The employment ends and the account is suspended, which signs the person out."
          action="Complete and suspend account"
          onConfirm={() =>
            save('POST', `${base}/offboarding/completion`, { version }, 'Offboarding completed.')
          }
          onClose={close}
        />
      )}
      {editing === 'item' && (
        <EntityDialog
          title="Add checklist item"
          submitLabel="Save item"
          schema={checklistItemSchema}
          fields={[{ name: 'label', label: 'Item' }]}
          defaults={{ label: '' }}
          onSubmit={(body) => save('POST', `${base}/checklist`, body, 'Item added.')}
          onClose={close}
        />
      )}
      {editing === 'contract' && (
        <EntityDialog
          title="Add contract"
          description="Contracts are kept as recorded; add a new one when terms change."
          submitLabel="Save contract"
          schema={contractSchema}
          fields={[
            {
              name: 'category',
              label: 'Category',
              type: 'select',
              options: choices(EMPLOYMENT_CATEGORIES),
            },
            { name: 'startsOn', label: 'Start date', type: 'date' },
            { name: 'endsOn', label: 'End date, if fixed', type: 'date' },
            { name: 'hoursPerWeek', label: 'Hours a week', type: 'number' },
            { name: 'reference', label: 'Reference' },
            { name: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          defaults={{
            category: employee.category,
            startsOn: employee.startedOn,
            endsOn: '',
            hoursPerWeek: null,
            reference: '',
            notes: '',
          }}
          onSubmit={(body) => save('POST', `${base}/contracts`, body, 'Contract saved.')}
          onClose={close}
        />
      )}
    </>
  );
}

function EmployeeView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const employee = useQuery({
    queryKey: ['hr', 'employee', id],
    queryFn: ({ signal }) => getData<EmployeeDetail>(`/hr/employees/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('staff')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All employees
      </Link>
      <Loaded query={employee}>{(data) => <Employee employee={data} />}</Loaded>
    </div>
  );
}

export default function EmployeePage() {
  return (
    <RequireAccess anyOf={['staff.read']}>
      <EmployeeView />
    </RequireAccess>
  );
}
