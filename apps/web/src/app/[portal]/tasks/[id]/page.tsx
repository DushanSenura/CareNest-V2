'use client';

import type { CareTaskSummary, TaskDetail } from '@carenest/types';
import { Badge, Button, CheckboxField, EmptyState, SelectField } from '@carenest/ui';
import {
  escalateTaskSchema,
  taskChecklistSchema,
  taskCommentSchema,
  verifyTaskSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { PriorityBadge } from '@/features/care/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { useCareSave } from '@/features/offline/offline';
import { formatDateTime, humanise } from '@/lib/format';

function Task({ data }: { data: TaskDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const careSave = useCareSave();
  const [adding, setAdding] = useState<'item' | 'comment' | null>(null);
  const { task } = data;
  const acts = can('tasks.update_assigned') || can('tasks.manage');
  const open = task.status === 'OPEN' || task.status === 'IN_PROGRESS';
  const check = useMutation({
    // Only ticking can wait for a connection; reopening an item needs one.
    networkMode: 'always',
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      done
        ? careSave(`/care/task-items/${id}`, { done }, 'Checklist saved.')
        : save('POST', `/care/task-items/${id}`, { done }, 'Checklist saved.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return save('POST', `/care/tasks/${task.id}/attachments`, body, 'File attached.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const manages = can('tasks.manage');
  const [deciding, setDeciding] = useState<'accept' | 'return' | 'escalate' | null>(null);
  const remove = useMutation({
    mutationFn: (dependsOnId: string) =>
      save('POST', `/care/tasks/${task.id}/dependencies/removal`, { dependsOnId }, 'Removed.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const others = useQuery({
    queryKey: ['care', 'dependency-options', task.facility.id],
    enabled: manages && open,
    queryFn: ({ signal }) =>
      getData<CareTaskSummary[]>(`/care/tasks?facilityId=${task.facility.id}&pageSize=100`, signal),
  });
  const choosable = (others.data ?? []).filter(
    (item) =>
      item.id !== task.id &&
      (item.status === 'OPEN' || item.status === 'IN_PROGRESS') &&
      !data.dependencies.some((waited) => waited.id === item.id),
  );
  const add = (label: string, kind: 'item' | 'comment') => (
    <Button size="sm" onClick={() => setAdding(kind)}>
      <Plus aria-hidden />
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={task.title} description="Task" />
        <Badge tone={task.status === 'DONE' ? 'success' : 'neutral'}>{humanise(task.status)}</Badge>
        {task.overdue && <Badge tone="danger">Overdue</Badge>}
        <PriorityBadge priority={task.priority} />
        {task.escalated && open && <Badge tone="danger">Escalated</Badge>}
        {task.awaitingVerification && <Badge tone="warning">To be checked</Badge>}
      </div>
      <div className="flex flex-wrap gap-2">
        {task.awaitingVerification && manages && (
          <>
            <Button onClick={() => setDeciding('accept')}>Accept work</Button>
            <Button variant="secondary" onClick={() => setDeciding('return')}>
              Send back
            </Button>
          </>
        )}
        {open && acts && (
          <Button variant="secondary" onClick={() => setDeciding('escalate')}>
            Escalate
          </Button>
        )}
      </div>
      <Panel title="Details">
        <Facts
          items={[
            ['Due', `${formatDay(task.dueOn)}${task.dueTime ? ` ${task.dueTime}` : ''}`],
            ['Category', humanise(task.category)],
            ['Assigned to', task.assignee?.name],
            ...(task.verifiedBy ? [['Checked by', task.verifiedBy] as [string, string]] : []),
            ['Team', task.department?.name],
            ['Resident', task.resident?.name],
            ['Facility', task.facility.name],
            ['Description', task.description],
            ...(task.outcomeNote ? [['Outcome', task.outcomeNote] as [string, string]] : []),
          ]}
        />
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Checklist" action={acts && open && add('Add item', 'item')}>
          {data.checklist.length === 0 ? (
            <EmptyState title="No checklist items" />
          ) : (
            <ul aria-label="Checklist" className="grid gap-1 text-sm">
              {data.checklist.map((item) => (
                <li key={item.id}>
                  <CheckboxField
                    label={item.label}
                    // Shows the choice at once; the saved state replaces it.
                    checked={
                      check.isPending && check.variables.id === item.id
                        ? check.variables.done
                        : !!item.done
                    }
                    disabled={!acts || !open || check.isPending}
                    onChange={(event) => check.mutate({ id: item.id, done: event.target.checked })}
                  />
                  {item.done && (
                    <p className="text-muted-foreground">
                      {item.done.by} · {formatDateTime(item.done.at)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Comments" action={acts && add('Add comment', 'comment')}>
          {data.comments.length === 0 ? (
            <EmptyState title="No comments" />
          ) : (
            <ul aria-label="Comments" className="divide-y text-sm">
              {data.comments.map((comment) => (
                <li key={comment.id} className="py-2">
                  <p className="whitespace-pre-line">{comment.body}</p>
                  <p className="text-muted-foreground">
                    {comment.by} · {formatDateTime(comment.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Waits for">
          <div className="grid gap-3 text-sm">
            {data.dependencies.length === 0 ? (
              <p className="text-muted-foreground">This task does not wait for any other.</p>
            ) : (
              <ul aria-label="Waits for" className="divide-y">
                {data.dependencies.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                      href={`${href('tasks')}/${item.id}`}
                    >
                      {item.title}
                    </Link>
                    <span className="flex items-center gap-2">
                      <Badge tone={item.blocking ? 'warning' : 'success'}>
                        {item.blocking ? 'Not finished' : 'Finished'}
                      </Badge>
                      {manages && open && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Remove: ${item.title}`}
                          onClick={() => remove.mutate(item.id)}
                        >
                          Remove
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {manages && open && choosable.length > 0 && (
              <SelectField
                label="Add a task to wait for"
                value=""
                onChange={(event) => {
                  const dependsOnId = event.target.value;
                  if (!dependsOnId) return;
                  save(
                    'POST',
                    `/care/tasks/${task.id}/dependencies`,
                    { dependsOnId },
                    'Added.',
                  ).catch((error: unknown) => toast.error(errorMessage(error)));
                }}
              >
                <option value="">Choose a task</option>
                {choosable.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
        </Panel>
        <Panel title="Attachments">
          <div className="grid gap-3 text-sm">
            {data.attachments.length === 0 ? (
              <p className="text-muted-foreground">No files.</p>
            ) : (
              <ul aria-label="Attachments" className="divide-y">
                {data.attachments.map((file) => (
                  <li key={file.id} className="py-1">
                    <a
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                      href={`/api/v1/care/task-attachments/${file.id}/download`}
                      download
                    >
                      {file.fileName}
                    </a>
                    <p className="text-muted-foreground">
                      {file.by} · {formatDateTime(file.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {acts && open && (
              <label className="grid gap-1 font-medium">
                Attach a PDF or image (up to 8 MB)
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="min-h-11 text-sm font-normal"
                  disabled={upload.isPending}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) upload.mutate(file);
                    event.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
        </Panel>
        <Panel title="History">
          {data.history.length === 0 ? (
            <EmptyState title="No history yet" />
          ) : (
            <ol aria-label="Task history" className="divide-y text-sm">
              {data.history.map((event) => (
                <li key={event.id} className="py-2">
                  <span className="font-medium">{humanise(event.kind)}</span>
                  {event.detail && ` · ${humanise(event.detail)}`}
                  <p className="text-muted-foreground">
                    {event.by} · {formatDateTime(event.at)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
      {(deciding === 'accept' || deciding === 'return') && (
        <EntityDialog
          title={deciding === 'accept' ? 'Accept work' : 'Send back'}
          submitLabel="Confirm"
          schema={verifyTaskSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ accepted: deciding === 'accept', note: '', version: task.version }}
          onSubmit={(body) => save('POST', `/care/tasks/${task.id}/verification`, body, 'Saved.')}
          onClose={() => setDeciding(null)}
        />
      )}
      {deciding === 'escalate' && (
        <EntityDialog
          title="Escalate task"
          description="Tells the person who set the task and the person doing it."
          submitLabel="Escalate task"
          schema={escalateTaskSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save('POST', `/care/tasks/${task.id}/escalation`, body, 'Task escalated.')
          }
          onClose={() => setDeciding(null)}
        />
      )}
      {adding === 'item' && (
        <EntityDialog
          title="Add checklist item"
          submitLabel="Save item"
          schema={taskChecklistSchema}
          fields={[{ name: 'label', label: 'Item' }]}
          defaults={{ label: '' }}
          onSubmit={(body) => save('POST', `/care/tasks/${task.id}/checklist`, body, 'Item added.')}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'comment' && (
        <EntityDialog
          title="Add comment"
          submitLabel="Save comment"
          schema={taskCommentSchema}
          fields={[{ name: 'body', label: 'Comment', type: 'textarea' }]}
          defaults={{ body: '' }}
          onSubmit={(body) =>
            save('POST', `/care/tasks/${task.id}/comments`, body, 'Comment added.')
          }
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

function TaskView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const task = useQuery({
    queryKey: ['care', 'task', id],
    queryFn: ({ signal }) => getData<TaskDetail>(`/care/tasks/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('tasks')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All tasks
      </Link>
      <Loaded query={task}>{(data) => <Task data={data} />}</Loaded>
    </div>
  );
}

export default function TaskPage() {
  return (
    <RequireAccess anyOf={['tasks.read']}>
      <TaskView />
    </RequireAccess>
  );
}
