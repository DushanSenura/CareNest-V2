'use client';

import type { RehabPlanDetail } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import {
  closeRehabPlanSchema,
  PROGRESS_RATINGS,
  rehabExerciseSchema,
  rehabGoalSchema,
  rehabProgressSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentLink, State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

/** The whole content of a draft, which the server replaces on every save. */
const bodyOf = (plan: RehabPlanDetail) => ({
  title: plan.title,
  startsOn: plan.startsOn,
  reviewOn: plan.reviewOn,
  precautions: plan.precautions,
  goals: plan.goals.map(({ description, target }) => ({ description, target })),
  exercises: plan.exercises.map(({ name, instructions, frequency }) => ({
    name,
    instructions,
    frequency,
  })),
  version: plan.version,
});

const detailsSchema = z.object({
  title: z.string().trim().min(1, 'Required'),
  startsOn: z.iso.date('Enter a date'),
  reviewOn: z.iso.date('Enter a date'),
  precautions: z.string(),
});

type Editing =
  | { kind: 'details' | 'goal' | 'exercise' | 'activate' | 'close' }
  | { kind: 'remove'; what: 'goals' | 'exercises'; index: number }
  | { kind: 'progress'; goalId: string };

function Plan({ plan }: { plan: RehabPlanDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const manages = can('rehabilitation.manage');
  const draft = manages && plan.status === 'DRAFT';
  const active = plan.status === 'ACTIVE';
  const base = `/rehab/plans/${plan.id}`;
  const update = (changes: object, message: string) =>
    save('PUT', base, { ...bodyOf(plan), ...changes }, message);
  const add = (title: string, action: () => void) => (
    <Button size="sm" onClick={action}>
      <Plus aria-hidden />
      {title}
    </Button>
  );
  const remove = (what: 'goals' | 'exercises', index: number, name: string) => (
    <Button
      size="sm"
      variant="secondary"
      aria-label={`Remove: ${name}`}
      onClick={() => setEditing({ kind: 'remove', what, index })}
    >
      Remove
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle title={plan.title} description="Rehabilitation plan" />
          <State value={plan.status} />
        </div>
        {manages && (draft || active) && (
          <div className="flex flex-wrap gap-2">
            {draft && (
              <>
                <Button variant="secondary" onClick={() => setEditing({ kind: 'details' })}>
                  Edit details
                </Button>
                <Button onClick={() => setEditing({ kind: 'activate' })}>Start plan</Button>
              </>
            )}
            <Button variant="secondary" onClick={() => setEditing({ kind: 'close' })}>
              Close plan
            </Button>
          </div>
        )}
      </div>
      {draft && (
        <Alert>A draft. Once started, its goals and exercises are fixed; revise with a copy.</Alert>
      )}
      <Panel title="Plan">
        <p className="mb-3 text-sm">
          <ResidentLink resident={plan.resident} />
        </p>
        <Facts
          items={[
            ['Starts', formatDay(plan.startsOn)],
            ['Review', formatDay(plan.reviewOn)],
            ['Precautions', plan.precautions],
            [
              'Started by',
              plan.approved && `${plan.approved.by}, ${formatDateTime(plan.approved.at)}`,
            ],
            ...(plan.closingNote ? [['Closing note', plan.closingNote] as [string, string]] : []),
          ]}
        />
      </Panel>
      <Panel
        title="Goals and progress"
        action={draft && add('Add goal', () => setEditing({ kind: 'goal' }))}
      >
        {plan.goals.length === 0 ? (
          <EmptyState title="No goals yet" />
        ) : (
          <ol aria-label="Goals" className="divide-y text-sm">
            {plan.goals.map((goal, index) => (
              <li key={goal.id} className="grid gap-1.5 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">
                    {goal.description}
                    {goal.target && (
                      <span className="font-normal text-muted-foreground">
                        {' '}
                        · target: {goal.target}
                      </span>
                    )}
                  </p>
                  {draft && remove('goals', index, goal.description)}
                  {manages && active && (
                    <Button
                      size="sm"
                      aria-label={`Record progress for goal ${index + 1}`}
                      onClick={() => setEditing({ kind: 'progress', goalId: goal.id })}
                    >
                      Record progress
                    </Button>
                  )}
                </div>
                {goal.progress.map((entry) => (
                  <p key={entry.id}>
                    <span className="font-medium">{humanise(entry.rating)}</span>: {entry.note}
                    <span className="text-muted-foreground">
                      {' '}
                      · {entry.by}, {formatDateTime(entry.at)}
                    </span>
                  </p>
                ))}
              </li>
            ))}
          </ol>
        )}
      </Panel>
      <Panel
        title="Exercise programme"
        action={draft && add('Add exercise', () => setEditing({ kind: 'exercise' }))}
      >
        {plan.exercises.length === 0 ? (
          <EmptyState title="No exercises yet" />
        ) : (
          <ul aria-label="Exercises" className="divide-y text-sm">
            {plan.exercises.map((exercise, index) => (
              <li
                key={exercise.id}
                className="flex flex-wrap items-start justify-between gap-2 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {exercise.name} · {exercise.frequency}
                  </p>
                  <p className="whitespace-pre-line">{exercise.instructions}</p>
                </div>
                {draft && remove('exercises', index, exercise.name)}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {editing?.kind === 'details' && (
        <EntityDialog
          title="Edit plan details"
          submitLabel="Save details"
          schema={detailsSchema}
          fields={[
            { name: 'title', label: 'Plan title' },
            { name: 'startsOn', label: 'Start date', type: 'date' },
            { name: 'reviewOn', label: 'Review date', type: 'date' },
            { name: 'precautions', label: 'Precautions', type: 'textarea' },
          ]}
          defaults={{
            title: plan.title,
            startsOn: plan.startsOn,
            reviewOn: plan.reviewOn,
            precautions: plan.precautions ?? '',
          }}
          onSubmit={(values) => update(values as object, 'Plan saved.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'goal' && (
        <EntityDialog
          title="Add goal"
          submitLabel="Save goal"
          schema={rehabGoalSchema}
          fields={[
            { name: 'description', label: 'Goal' },
            { name: 'target', label: 'Target' },
          ]}
          defaults={{ description: '', target: '' }}
          onSubmit={(goal) => update({ goals: [...bodyOf(plan).goals, goal] }, 'Goal saved.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'exercise' && (
        <EntityDialog
          title="Add exercise"
          submitLabel="Save exercise"
          schema={rehabExerciseSchema}
          fields={[
            { name: 'name', label: 'Exercise' },
            { name: 'frequency', label: 'How often' },
            { name: 'instructions', label: 'Instructions', type: 'textarea' },
          ]}
          defaults={{ name: '', frequency: '', instructions: '' }}
          onSubmit={(exercise) =>
            update({ exercises: [...bodyOf(plan).exercises, exercise] }, 'Exercise saved.')
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'remove' && (
        <ConfirmDialog
          title="Remove from the draft?"
          description="It is removed from this draft only."
          action="Remove"
          onConfirm={() =>
            update(
              {
                [editing.what]: bodyOf(plan)[editing.what].filter((_, at) => at !== editing.index),
              },
              'Removed.',
            )
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'activate' && (
        <ConfirmDialog
          title="Start this plan?"
          description="You confirm it as the responsible clinician. Goals and exercises can no longer be edited."
          action="Start"
          onConfirm={() =>
            save('POST', `${base}/activation`, { version: plan.version }, 'Plan started.')
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'close' && (
        <EntityDialog
          title="Close plan"
          description="Future sessions booked under the plan are cancelled."
          submitLabel="Close plan now"
          schema={closeRehabPlanSchema}
          fields={[
            {
              name: 'outcome',
              label: 'Outcome',
              type: 'select',
              options: choices(active ? ['COMPLETED', 'DISCONTINUED'] : ['DISCONTINUED']),
            },
            { name: 'note', label: 'Closing note', type: 'textarea' },
          ]}
          defaults={{
            outcome: active ? 'COMPLETED' : 'DISCONTINUED',
            note: '',
            version: plan.version,
          }}
          onSubmit={(body) => save('POST', `${base}/closure`, body, 'Plan closed.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'progress' && (
        <EntityDialog
          title="Record progress"
          submitLabel="Save progress"
          schema={rehabProgressSchema}
          fields={[
            { name: 'rating', label: 'Rating', type: 'select', options: choices(PROGRESS_RATINGS) },
            { name: 'note', label: 'Notes', type: 'textarea' },
          ]}
          defaults={{ rating: 'ON_TRACK', note: '' }}
          onSubmit={(body) =>
            save('POST', `/rehab/goals/${editing.goalId}/progress`, body, 'Progress saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

function PlanView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const plan = useQuery({
    queryKey: ['rehab', 'plan', id],
    queryFn: ({ signal }) => getData<RehabPlanDetail>(`/rehab/plans/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('rehab-plans')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All rehabilitation plans
      </Link>
      <Loaded query={plan}>{(data) => <Plan plan={data} />}</Loaded>
    </div>
  );
}

export default function RehabPlanPage() {
  return (
    <RequireAccess anyOf={['rehabilitation.read']}>
      <PlanView />
    </RequireAccess>
  );
}
