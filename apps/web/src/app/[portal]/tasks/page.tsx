'use client';

import type { CareTaskSummary, Named } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  CARE_PRIORITIES,
  createTaskSchema,
  TASK_CATEGORIES,
  TASK_RECURRENCES,
  TASK_STATUSES,
  taskStatusSchema,
  updateTaskSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { PriorityBadge, useCareResidents } from '@/features/care/shared';
import { TaskBoard } from '@/features/care/task-board';
import { useScheduleOptions } from '@/features/schedule/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import {
  choices,
  FilterSelect,
  formatDay,
  today,
  usePlaceFields,
} from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';

function TaskDialog({ task, onClose }: { task: CareTaskSummary | null; onClose: () => void }) {
  const save = useSave();
  const place = usePlaceFields();
  const residents = useCareResidents();
  const options = useScheduleOptions();
  const [chosen, setChosen] = useState({ facilityId: '', residentId: '' });
  const facilityId = task?.facility.id ?? (chosen.facilityId || place.defaults.facilityId || '');
  const residentId = task?.resident?.id ?? chosen.residentId;
  const assignees = useQuery({
    queryKey: ['care', 'assignees', facilityId, residentId],
    enabled: !!facilityId,
    queryFn: ({ signal }) =>
      getData<Named[]>(
        `/care/assignees?facilityId=${facilityId}${residentId ? `&residentId=${residentId}` : ''}`,
        signal,
      ),
  });
  if (!place.ready) return null;
  const shared: FieldConfig[] = [
    { name: 'title', label: 'Task' },
    { name: 'category', label: 'Category', type: 'select', options: choices(TASK_CATEGORIES) },
    { name: 'priority', label: 'Priority', type: 'select', options: choices(CARE_PRIORITIES) },
    { name: 'dueOn', label: 'Due date', type: 'date' },
    { name: 'dueTime', label: 'Due time', hint: 'Optional, such as 14:30' },
    {
      name: 'recurrence',
      label: 'Repeats',
      type: 'select',
      options: [{ value: 'NONE', label: 'Does not repeat' }, ...choices(TASK_RECURRENCES.slice(1))],
    },
    {
      name: 'assigneeId',
      label: 'Assigned to',
      type: 'select',
      placeholder: 'Not assigned',
      options: (assignees.data ?? []).map((person) => ({
        value: person.id,
        label: person.name,
      })),
    },
    {
      name: 'departmentId',
      label: 'Team',
      type: 'select',
      placeholder: 'No team',
      options: (form) =>
        (
          options.data?.facilities.find((f) => f.id === (form.facilityId ?? facilityId))
            ?.departments ?? []
        ).map((department) => ({ value: department.id, label: department.name })),
    },
    {
      name: 'requiresVerification',
      label: 'Someone else checks it when done',
      type: 'boolean',
      options: [
        { value: 'false', label: 'No' },
        { value: 'true', label: 'Yes' },
      ],
    },
    { name: 'description', label: 'Details', type: 'textarea' },
  ];
  const values = {
    title: task?.title ?? '',
    category: task?.category ?? 'CARE',
    requiresVerification: task?.requiresVerification ?? false,
    priority: task?.priority ?? 'ROUTINE',
    dueOn: task?.dueOn ?? today(),
    dueTime: task?.dueTime ?? '',
    recurrence: task?.recurrence ?? 'NONE',
    assigneeId: task?.assignee?.id ?? null,
    departmentId: task?.department?.id ?? null,
    description: task?.description ?? '',
  };
  return task ? (
    <EntityDialog
      title="Edit task"
      submitLabel="Save task"
      schema={updateTaskSchema}
      fields={shared}
      defaults={{ ...values, version: task.version }}
      onSubmit={(body) => save('PATCH', `/care/tasks/${task.id}`, body, 'Task saved.')}
      onClose={onClose}
    />
  ) : (
    <EntityDialog
      title="New task"
      submitLabel="Create task"
      schema={createTaskSchema}
      fields={[
        ...place.fields,
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Not about one resident',
          options: (form) =>
            (residents.data ?? [])
              .filter(
                (person) =>
                  person.facilityId === form.facilityId && person.status !== 'PENDING_ADMISSION',
              )
              .map((person) => ({ value: person.id, label: person.name })),
        },
        ...shared,
      ]}
      defaults={{ ...place.defaults, residentId: null, ...values }}
      onValuesChange={(form) => {
        const next = {
          facilityId: (form.facilityId as string | null) ?? '',
          residentId: (form.residentId as string | null) ?? '',
        };
        if (next.facilityId !== chosen.facilityId || next.residentId !== chosen.residentId) {
          setChosen(next);
        }
      }}
      onSubmit={(body) => save('POST', '/care/tasks', body, 'Task created.')}
      onClose={onClose}
    />
  );
}

function Tasks() {
  const { can, href } = useUser();
  const save = useSave();
  const manage = can('tasks.manage');
  const [status, setStatus] = useState('OPEN');
  const [who, setWho] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<CareTaskSummary | 'new' | null>(null);
  const [closing, setClosing] = useState<{
    task: CareTaskSummary;
    status: 'DONE' | 'CANCELLED';
  } | null>(null);
  const start = useMutation({
    mutationFn: (task: CareTaskSummary) =>
      save(
        'POST',
        `/care/tasks/${task.id}/status`,
        { status: 'IN_PROGRESS', version: task.version },
        'Task started.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const [board, setBoard] = useState(false);
  return (
    <div className="grid gap-4">
      <div role="group" aria-label="View" className="flex gap-2">
        {[false, true].map((value) => (
          <Button
            key={String(value)}
            size="sm"
            variant={board === value ? 'primary' : 'secondary'}
            aria-pressed={board === value}
            onClick={() => setBoard(value)}
          >
            {value ? 'Board' : 'List'}
          </Button>
        ))}
      </div>
      {board ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">{manage ? 'Tasks' : 'My tasks'}</h1>
            {manage && <Button onClick={() => setEditing('new')}>New task</Button>}
          </div>
          <TaskBoard />
        </>
      ) : (
        <ResourceList<CareTaskSummary>
          title={manage ? 'Tasks' : 'My tasks'}
          path="care/tasks"
          searchLabel="Search tasks"
          filters={{
            category: category || undefined,
            awaiting: who === 'awaiting' ? 'true' : undefined,
            status: who === 'awaiting' ? undefined : status || undefined,
            mine: who === 'mine' ? 'true' : undefined,
            overdue: who === 'overdue' ? 'true' : undefined,
          }}
          filterControls={
            <div className="grid gap-3 sm:flex">
              <FilterSelect
                label="Status"
                all="All statuses"
                value={status}
                onChange={setStatus}
                options={choices(TASK_STATUSES)}
              />
              <FilterSelect
                label="Category"
                all="All categories"
                value={category}
                onChange={setCategory}
                options={choices(TASK_CATEGORIES)}
              />
              <FilterSelect
                label="Show"
                all="Everything"
                value={who}
                onChange={setWho}
                options={[
                  { value: 'mine', label: 'Assigned to me' },
                  { value: 'overdue', label: 'Overdue' },
                  { value: 'awaiting', label: 'Waiting to be checked' },
                ]}
              />
            </div>
          }
          create={manage ? { label: 'New task', onClick: () => setEditing('new') } : undefined}
          renderItem={(task) => {
            const open = task.status === 'OPEN' || task.status === 'IN_PROGRESS';
            // People without management rights see only their own and their team's tasks.
            const mayAct = manage || can('tasks.update_assigned');
            return (
              <>
                <div className="min-w-0 text-sm">
                  <Link
                    href={`${href('tasks')}/${task.id}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  >
                    {task.title}
                  </Link>
                  <p className="text-muted-foreground">
                    {[
                      humanise(task.category),
                      task.resident?.name,
                      task.facility.name,
                      `due ${formatDay(task.dueOn)}${task.dueTime ? ` ${task.dueTime}` : ''}`,
                      task.recurrence !== 'NONE' && `repeats ${task.recurrence.toLowerCase()}`,
                      task.assignee?.name ?? (task.department ? null : 'not assigned'),
                      task.department && `team ${task.department.name}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {task.description && <p className="text-muted-foreground">{task.description}</p>}
                  {task.outcomeNote && <p className="text-muted-foreground">{task.outcomeNote}</p>}
                  {task.completedBy && (
                    <p className="text-muted-foreground">Completed by {task.completedBy}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {task.overdue && <Badge tone="danger">Overdue</Badge>}
                  {task.blockedBy > 0 && <Badge tone="warning">Waiting on another task</Badge>}
                  {task.escalated && open && <Badge tone="danger">Escalated</Badge>}
                  {task.awaitingVerification && <Badge tone="warning">To be checked</Badge>}
                  <PriorityBadge priority={task.priority} />
                  <Badge tone={task.status === 'DONE' ? 'success' : 'neutral'}>
                    {humanise(task.status)}
                  </Badge>
                  {open && mayAct && can('tasks.update_assigned') && task.status === 'OPEN' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Start ${task.title}`}
                      onClick={() => start.mutate(task)}
                    >
                      Start
                    </Button>
                  )}
                  {open && mayAct && (
                    <Button
                      size="sm"
                      aria-label={`Done: ${task.title}`}
                      onClick={() => setClosing({ task, status: 'DONE' })}
                    >
                      Done
                    </Button>
                  )}
                  {open && manage && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Edit ${task.title}`}
                        onClick={() => setEditing(task)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Cancel ${task.title}`}
                        onClick={() => setClosing({ task, status: 'CANCELLED' })}
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              </>
            );
          }}
        />
      )}
      {editing && (
        <TaskDialog task={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {closing && (
        <EntityDialog
          title={closing.status === 'DONE' ? 'Complete task' : 'Cancel task'}
          description={closing.task.title}
          submitLabel={closing.status === 'DONE' ? 'Mark as done' : 'Cancel the task'}
          schema={taskStatusSchema}
          fields={[
            {
              name: 'note',
              label: closing.status === 'DONE' ? 'Note (optional)' : 'Reason',
              type: 'textarea',
            },
          ]}
          defaults={{ status: closing.status, note: '', version: closing.task.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/care/tasks/${closing.task.id}/status`,
              body,
              closing.status === 'DONE' ? 'Task completed.' : 'Task cancelled.',
            )
          }
          onClose={() => setClosing(null)}
        />
      )}
    </div>
  );
}

export default function TasksPage() {
  return (
    <RequireAccess anyOf={['tasks.read']}>
      <Tasks />
    </RequireAccess>
  );
}
