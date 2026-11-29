'use client';

import type { TaskDetail } from '@carenest/types';
import { Badge, Button, CheckboxField, EmptyState } from '@carenest/ui';
import { taskChecklistSchema, taskCommentSchema } from '@carenest/validation';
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
import { formatDateTime, humanise } from '@/lib/format';

function Task({ data }: { data: TaskDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [adding, setAdding] = useState<'item' | 'comment' | null>(null);
  const { task } = data;
  const acts = can('tasks.update_assigned') || can('tasks.manage');
  const open = task.status === 'OPEN' || task.status === 'IN_PROGRESS';
  const check = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      save('POST', `/care/task-items/${id}`, { done }, 'Checklist saved.'),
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
      </div>
      <Panel title="Details">
        <Facts
          items={[
            ['Due', `${formatDay(task.dueOn)}${task.dueTime ? ` ${task.dueTime}` : ''}`],
            ['Assigned to', task.assignee?.name],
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
