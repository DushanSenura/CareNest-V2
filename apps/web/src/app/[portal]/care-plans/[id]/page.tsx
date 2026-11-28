'use client';

import type { CarePlanDetail } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import {
  goalProgressSchema,
  planActionSchema,
  planReviewSchema,
  PROGRESS_RATINGS,
  returnPlanSchema,
  REVIEW_OUTCOMES,
} from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import {
  activityDefaults,
  activityFields,
  activityFormSchema,
  PlanBadge,
  PriorityBadge,
  scheduleText,
} from '@/features/care/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay } from '@/features/residents/shared';
import { getData, send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

/** The whole content of a draft, which the server replaces on every save. */
const bodyOf = (plan: CarePlanDetail) => ({
  title: plan.title,
  startsOn: plan.startsOn,
  reviewOn: plan.reviewOn,
  instructions: plan.instructions,
  preferences: plan.preferences,
  goals: plan.goals.map(({ description, targetOn }) => ({ description, targetOn })),
  activities: plan.activities.map(
    ({ category, title, instructions, priority, times, weekdays }) => ({
      category,
      title,
      instructions,
      priority,
      times,
      weekdays,
    }),
  ),
  version: plan.version,
});

const detailsSchema = z.object({
  title: z.string().trim().min(1, 'Required'),
  startsOn: z.iso.date('Enter a date'),
  reviewOn: z.iso.date('Enter a date'),
  instructions: z.string(),
  preferences: z.string(),
});
const goalFormSchema = z.object({
  description: z.string().trim().min(1, 'Required').max(500),
  targetOn: z.string(),
});

type Editing =
  | { kind: 'details' }
  | { kind: 'goal'; index: number | null }
  | { kind: 'activity'; index: number | null }
  | { kind: 'remove'; what: 'goals' | 'activities'; index: number }
  | { kind: 'progress'; goalId: string }
  | { kind: 'submit' | 'approve' | 'return' | 'review' };

const replaceAt = <T,>(items: T[], index: number | null, item: T) =>
  index === null ? [...items, item] : items.map((old, at) => (at === index ? item : old));

function Plan({ plan }: { plan: CarePlanDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<Editing | null>(null);
  const close = () => setOpen(null);
  const base = `/care/plans/${plan.id}`;
  const draft = plan.status === 'DRAFT' && can('care_plans.update');
  const put = (change: object, message: string) =>
    save('PUT', base, { ...bodyOf(plan), ...change }, message);
  const body = bodyOf(plan);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title={plan.title}
            description={`${plan.resident.name} · version ${plan.revision}`}
          />
          <PlanBadge status={plan.status} />
          {plan.reviewOverdue && <Badge tone="danger">Review overdue</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          {draft && (
            <>
              <Button variant="secondary" onClick={() => setOpen({ kind: 'details' })}>
                Edit details
              </Button>
              <Button onClick={() => setOpen({ kind: 'submit' })}>Submit for approval</Button>
            </>
          )}
          {plan.status === 'PENDING_REVIEW' && can('care_plans.review') && (
            <>
              <Button variant="secondary" onClick={() => setOpen({ kind: 'return' })}>
                Return for changes
              </Button>
              <Button onClick={() => setOpen({ kind: 'approve' })}>Approve plan</Button>
            </>
          )}
          {plan.status === 'ACTIVE' && can('care_plans.review') && (
            <Button onClick={() => setOpen({ kind: 'review' })}>Record review</Button>
          )}
        </div>
      </div>
      {plan.returnNote && <Alert>Returned for changes: {plan.returnNote}</Alert>}

      <Panel title="Plan">
        <Facts
          items={[
            ['Start date', formatDay(plan.startsOn)],
            ['Review date', formatDay(plan.reviewOn)],
            ['In force from', plan.activatedOn && formatDay(plan.activatedOn)],
            ['Ended', plan.endedOn ? formatDay(plan.endedOn) : '—'],
            ['Written by', plan.createdBy],
            [
              'Approved by',
              plan.approvedBy &&
                `${plan.approvedBy}, ${plan.approvedAt && formatDateTime(plan.approvedAt)}`,
            ],
            ['Care instructions', plan.instructions],
            ['Resident preferences', plan.preferences],
          ]}
        />
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel
          title="Goals and progress"
          action={
            draft && (
              <Button size="sm" onClick={() => setOpen({ kind: 'goal', index: null })}>
                <Plus aria-hidden />
                Add goal
              </Button>
            )
          }
        >
          {plan.goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No goals yet.</p>
          ) : (
            <ul aria-label="Goals" className="divide-y text-sm">
              {plan.goals.map((goal, index) => (
                <li key={goal.id} className="grid gap-1 py-2.5">
                  <p className="font-medium">{goal.description}</p>
                  {goal.targetOn && (
                    <p className="text-muted-foreground">Target {formatDay(goal.targetOn)}</p>
                  )}
                  {goal.progress.map((item) => (
                    <p key={item.id} className="text-muted-foreground">
                      <span className="font-medium text-foreground">{humanise(item.rating)}</span> ·{' '}
                      {item.note} · {item.by}, {formatDateTime(item.at)}
                    </p>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    {draft && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Edit goal ${index + 1}`}
                          onClick={() => setOpen({ kind: 'goal', index })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove goal ${index + 1}`}
                          onClick={() => setOpen({ kind: 'remove', what: 'goals', index })}
                        >
                          Remove
                        </Button>
                      </>
                    )}
                    {plan.status === 'ACTIVE' &&
                      (can('daily_care.create') || can('care_plans.update')) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Record progress for goal ${index + 1}`}
                          onClick={() => setOpen({ kind: 'progress', goalId: goal.id })}
                        >
                          Record progress
                        </Button>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Care activities"
          action={
            draft && (
              <Button size="sm" onClick={() => setOpen({ kind: 'activity', index: null })}>
                <Plus aria-hidden />
                Add activity
              </Button>
            )
          }
        >
          {plan.activities.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activities yet.</p>
          ) : (
            <ul aria-label="Care activities" className="divide-y text-sm">
              {plan.activities.map((activity, index) => (
                <li key={activity.id} className="grid gap-1 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{activity.title}</p>
                    <PriorityBadge priority={activity.priority} />
                  </div>
                  <p className="text-muted-foreground">
                    {humanise(activity.category)} · {scheduleText(activity)}
                  </p>
                  {activity.instructions && <p>{activity.instructions}</p>}
                  {draft && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Edit ${activity.title}`}
                        onClick={() => setOpen({ kind: 'activity', index })}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${activity.title}`}
                        onClick={() => setOpen({ kind: 'remove', what: 'activities', index })}
                      >
                        Remove
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Reviews">
          {plan.reviews.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not reviewed yet.</p>
          ) : (
            <ul aria-label="Reviews" className="divide-y text-sm">
              {plan.reviews.map((review) => (
                <li key={review.id} className="py-2">
                  <p className="font-medium">
                    {humanise(review.outcome)} · {review.by}, {formatDateTime(review.at)}
                  </p>
                  <p className="whitespace-pre-line">{review.notes}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Plan versions">
          <ul aria-label="Plan versions" className="divide-y text-sm">
            {plan.history.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                {item.id === plan.id ? (
                  <span className="py-2 font-medium">
                    Version {item.revision}: {item.title} (shown)
                  </span>
                ) : (
                  <Link
                    href={`${href('care-plans')}/${item.id}`}
                    className="inline-flex min-h-11 items-center text-primary underline"
                  >
                    Version {item.revision}: {item.title}
                  </Link>
                )}
                <PlanBadge status={item.status} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {open?.kind === 'details' && (
        <EntityDialog
          title="Edit plan details"
          submitLabel="Save draft"
          schema={detailsSchema}
          fields={[
            { name: 'title', label: 'Plan title' },
            { name: 'startsOn', label: 'Start date', type: 'date' },
            { name: 'reviewOn', label: 'Review date', type: 'date' },
            { name: 'instructions', label: 'Care instructions', type: 'textarea' },
            { name: 'preferences', label: 'Resident preferences', type: 'textarea' },
          ]}
          defaults={{
            title: plan.title,
            startsOn: plan.startsOn,
            reviewOn: plan.reviewOn,
            instructions: plan.instructions ?? '',
            preferences: plan.preferences ?? '',
          }}
          onSubmit={(values) => put(values as object, 'Draft saved.')}
          onClose={close}
        />
      )}
      {open?.kind === 'goal' && (
        <EntityDialog
          title={open.index === null ? 'Add goal' : 'Edit goal'}
          submitLabel="Save goal"
          schema={goalFormSchema}
          fields={[
            { name: 'description', label: 'Goal' },
            { name: 'targetOn', label: 'Target date', type: 'date' },
          ]}
          defaults={{
            description: open.index === null ? '' : plan.goals[open.index]!.description,
            targetOn: open.index === null ? '' : (plan.goals[open.index]!.targetOn ?? ''),
          }}
          onSubmit={(values) =>
            put({ goals: replaceAt<unknown>(body.goals, open.index, values) }, 'Goal saved.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'activity' && (
        <EntityDialog
          title={open.index === null ? 'Add care activity' : 'Edit care activity'}
          submitLabel="Save activity"
          schema={activityFormSchema}
          fields={activityFields}
          defaults={activityDefaults(open.index === null ? undefined : plan.activities[open.index])}
          onSubmit={(values) =>
            put(
              { activities: replaceAt<unknown>(body.activities, open.index, values) },
              'Activity saved.',
            )
          }
          onClose={close}
        />
      )}
      {open?.kind === 'remove' && (
        <ConfirmDialog
          title={open.what === 'goals' ? 'Remove this goal?' : 'Remove this activity?'}
          description="It is removed from this draft only."
          action="Remove"
          onConfirm={() =>
            put(
              { [open.what]: body[open.what].filter((_, index) => index !== open.index) },
              'Draft saved.',
            )
          }
          onClose={close}
        />
      )}
      {open?.kind === 'progress' && (
        <EntityDialog
          title="Record progress"
          submitLabel="Save progress"
          schema={goalProgressSchema}
          fields={[
            {
              name: 'rating',
              label: 'Progress',
              type: 'select',
              options: choices(PROGRESS_RATINGS),
            },
            { name: 'note', label: 'Notes', type: 'textarea' },
          ]}
          defaults={{ rating: 'ON_TRACK', note: '' }}
          onSubmit={(values) =>
            save('POST', `/care/goals/${open.goalId}/progress`, values, 'Progress recorded.')
          }
          onClose={close}
        />
      )}
      {(open?.kind === 'submit' || open?.kind === 'approve') && (
        <ConfirmDialog
          title={open.kind === 'submit' ? 'Submit for approval?' : 'Approve this plan?'}
          description={
            open.kind === 'submit'
              ? 'The plan cannot be edited while it awaits approval.'
              : 'It replaces the plan in force from its start date, or from today.'
          }
          action={open.kind === 'submit' ? 'Submit' : 'Approve'}
          onConfirm={() =>
            save(
              'POST',
              `${base}/${open.kind}`,
              planActionSchema.parse({ version: plan.version }),
              open.kind === 'submit' ? 'Plan submitted.' : 'Plan approved.',
            )
          }
          onClose={close}
        />
      )}
      {open?.kind === 'return' && (
        <EntityDialog
          title="Return for changes"
          submitLabel="Return plan"
          schema={returnPlanSchema}
          fields={[{ name: 'note', label: 'What needs changing', type: 'textarea' }]}
          defaults={{ note: '', version: plan.version }}
          onSubmit={(values) => save('POST', `${base}/return`, values, 'Plan returned.')}
          onClose={close}
        />
      )}
      {open?.kind === 'review' && (
        <EntityDialog
          title="Record review"
          submitLabel="Save review"
          schema={planReviewSchema}
          fields={[
            {
              name: 'outcome',
              label: 'Outcome',
              type: 'select',
              options: choices(REVIEW_OUTCOMES),
            },
            {
              name: 'nextReviewOn',
              label: 'Next review date',
              type: 'date',
              hidden: (values) => values.outcome !== 'CONTINUE',
            },
            { name: 'notes', label: 'Review notes', type: 'textarea' },
          ]}
          defaults={{
            outcome: 'CONTINUE',
            nextReviewOn: '',
            notes: '',
            version: plan.version,
          }}
          onSubmit={async (values) => {
            const result = await send<{ revisionId: string | null }>(
              'POST',
              `${base}/reviews`,
              values,
            );
            toast.success('Review recorded.');
            await queryClient.invalidateQueries({ queryKey: ['care'] });
            await queryClient.invalidateQueries({ queryKey: ['care/plans'] });
            if (result.revisionId) router.push(`${href('care-plans')}/${result.revisionId}`);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

function PlanLoader() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const plan = useQuery({
    queryKey: ['care', 'plan', id],
    queryFn: ({ signal }) => getData<CarePlanDetail>(`/care/plans/${id}`, signal),
  });
  return (
    <div className="grid grid-cols-1 gap-4">
      <Link
        href={href('care-plans')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All care plans
      </Link>
      <Loaded query={plan}>{(data) => <Plan plan={data} />}</Loaded>
    </div>
  );
}

export default function CarePlanPage() {
  return (
    <RequireAccess anyOf={['care_plans.read']}>
      <PlanLoader />
    </RequireAccess>
  );
}
