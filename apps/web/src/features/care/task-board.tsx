'use client';

import type { CareTaskSummary } from '@carenest/types';
import { Badge, Button, Card } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { api, errorMessage } from '@/lib/api';
import { PriorityBadge } from './shared';

const COLUMNS = [
  { status: 'OPEN', label: 'To do' },
  { status: 'IN_PROGRESS', label: 'In progress' },
  { status: 'DONE', label: 'Done' },
] as const;
type Column = (typeof COLUMNS)[number]['status'];

const LIMIT = 50;

/** The same tasks arranged by status. Cards move by button or by dragging. */
export function TaskBoard() {
  const { can, href } = useUser();
  const save = useSave();
  const [dragged, setDragged] = useState<CareTaskSummary | null>(null);
  const board = useQuery({
    queryKey: ['care', 'board'],
    queryFn: async ({ signal }) => {
      const columns = await Promise.all(
        COLUMNS.map(async ({ status }) => {
          const result = await api.request<CareTaskSummary[]>(
            `/care/tasks?status=${status}&pageSize=${LIMIT}`,
            { signal },
          );
          return {
            status,
            items: result.data,
            total: result.meta.pagination!.totalItems,
          };
        }),
      );
      return columns;
    },
  });
  const move = useMutation({
    mutationFn: ({ task, status }: { task: CareTaskSummary; status: Column }) =>
      save(
        'POST',
        `/care/tasks/${task.id}/status`,
        { status, version: task.version },
        status === 'DONE' ? 'Task completed.' : 'Task moved.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const mayMove = can('tasks.update_assigned') || can('tasks.manage');
  const movable = (task: CareTaskSummary) =>
    mayMove && (task.status === 'OPEN' || task.status === 'IN_PROGRESS');

  return (
    <Loaded query={board}>
      {(columns) => (
        <div className="grid items-start gap-3 lg:grid-cols-3">
          {columns.map((column) => {
            const { label } = COLUMNS.find((c) => c.status === column.status)!;
            return (
              <section
                key={column.status}
                aria-label={label}
                className="grid gap-2 rounded-xl border bg-primary/5 p-3"
                onDragOver={(event) => dragged && event.preventDefault()}
                onDrop={() => {
                  if (dragged && dragged.status !== column.status) {
                    move.mutate({ task: dragged, status: column.status });
                  }
                  setDragged(null);
                }}
              >
                <h2 className="font-semibold">
                  {label} ({column.total})
                </h2>
                {column.items.length === 0 && (
                  <p className="text-sm text-muted-foreground">No tasks.</p>
                )}
                <ul className="grid gap-2">
                  {column.items.map((task) => (
                    <li
                      key={task.id}
                      draggable={movable(task)}
                      onDragStart={() => setDragged(task)}
                      onDragEnd={() => setDragged(null)}
                    >
                      <Card className="grid gap-1.5 p-3 text-sm">
                        <Link
                          href={`${href('tasks')}/${task.id}`}
                          className="inline-flex min-h-11 items-center font-medium text-primary underline"
                        >
                          {task.title}
                        </Link>
                        <p className="text-muted-foreground">
                          Due {formatDay(task.dueOn)} ·{' '}
                          {task.assignee?.name ?? task.department?.name ?? 'not assigned'}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {task.overdue && <Badge tone="danger">Overdue</Badge>}
                          <PriorityBadge priority={task.priority} />
                        </div>
                        {movable(task) && (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={`${task.status === 'OPEN' ? 'Start' : 'Move to to do'}: ${task.title}`}
                              onClick={() =>
                                move.mutate({
                                  task,
                                  status: task.status === 'OPEN' ? 'IN_PROGRESS' : 'OPEN',
                                })
                              }
                            >
                              {task.status === 'OPEN' ? 'Start' : 'Move to to do'}
                            </Button>
                            <Button
                              size="sm"
                              aria-label={`Done: ${task.title}`}
                              onClick={() => move.mutate({ task, status: 'DONE' })}
                            >
                              Done
                            </Button>
                          </div>
                        )}
                      </Card>
                    </li>
                  ))}
                </ul>
                {column.total > column.items.length && (
                  <p className="text-sm text-muted-foreground">
                    Showing {column.items.length}. Use the list to see the rest.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Loaded>
  );
}
