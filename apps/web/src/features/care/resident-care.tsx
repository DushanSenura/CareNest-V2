'use client';

import type {
  AssessmentEntry,
  CarePlanSummary,
  CareRecordEntry,
  ObservationEntry,
} from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import { ASSESSMENT_KINDS, assessmentRecordSchema, SUPPORT_LEVELS } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { choices, formatDay, today } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { NewPlanDialog } from './new-plan-dialog';
import { ObservationDialog } from './record-dialogs';
import { PlanBadge } from './shared';

interface Props {
  residentId: string;
  name: string;
  closed: boolean;
}

export function ResidentPlans({ residentId, closed }: Props) {
  const { can, href } = useUser();
  const [creating, setCreating] = useState(false);
  const plans = useQuery({
    queryKey: ['care', 'resident-plans', residentId],
    queryFn: ({ signal }) =>
      getData<CarePlanSummary[]>(`/care/plans?residentId=${residentId}&pageSize=100`, signal),
  });
  const open = plans.data?.some((p) => p.status === 'DRAFT' || p.status === 'PENDING_REVIEW');
  return (
    <Panel
      title="Care plans"
      action={
        can('care_plans.create') &&
        !closed &&
        plans.data &&
        !open && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New care plan
          </Button>
        )
      }
    >
      <Loaded query={plans}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No care plan yet" />
          ) : (
            <ul aria-label="Care plans" className="divide-y text-sm">
              {[...items]
                .sort((a, b) => b.revision - a.revision)
                .map((plan) => (
                  <li
                    key={plan.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <Link
                      href={`${href('care-plans')}/${plan.id}`}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                    >
                      {plan.title}, version {plan.revision}
                    </Link>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-muted-foreground">
                        review {formatDay(plan.reviewOn)}
                      </span>
                      {plan.reviewOverdue && <Badge tone="danger">Review overdue</Badge>}
                      <PlanBadge status={plan.status} />
                    </span>
                  </li>
                ))}
            </ul>
          )
        }
      </Loaded>
      {creating && <NewPlanDialog residentId={residentId} onClose={() => setCreating(false)} />}
    </Panel>
  );
}

export function ResidentCareRecords({ residentId, name, closed }: Props) {
  const { can, href } = useUser();
  const [observing, setObserving] = useState(false);
  const records = useQuery({
    queryKey: ['care', 'records', residentId],
    enabled: can('daily_care.read'),
    queryFn: ({ signal }) =>
      getData<CareRecordEntry[]>(`/care/residents/${residentId}/records?pageSize=30`, signal),
  });
  const observations = useQuery({
    queryKey: ['care', 'observations', residentId],
    enabled: can('observations.read'),
    queryFn: ({ signal }) =>
      getData<ObservationEntry[]>(`/care/residents/${residentId}/observations`, signal),
  });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {can('daily_care.read') && (
        <Panel
          title="Recent care"
          action={<PanelLink href={href('daily-care')}>Daily care</PanelLink>}
        >
          <Loaded query={records}>
            {(items) =>
              items.length === 0 ? (
                <EmptyState title="No care recorded yet" />
              ) : (
                <ul aria-label="Recent care" className="divide-y text-sm">
                  {items.map((item) => (
                    <li key={item.id} className="py-2">
                      <p className="font-medium">
                        {item.title} · {humanise(item.outcome)}
                        {item.correction && ' (corrected)'}
                      </p>
                      <p className="text-muted-foreground">
                        {formatDay(item.careDate)} {item.dueTime} · {item.recordedBy}
                        {item.note && ` · ${item.note}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Panel>
      )}
      {can('observations.read') && (
        <Panel
          title="Observations"
          action={
            can('observations.create') &&
            !closed && (
              <Button size="sm" onClick={() => setObserving(true)}>
                <Plus aria-hidden />
                Add observation
              </Button>
            )
          }
        >
          <Loaded query={observations}>
            {(items) =>
              items.length === 0 ? (
                <EmptyState title="No observations yet" />
              ) : (
                <ul aria-label="Observations" className="divide-y text-sm">
                  {items.map((item) => (
                    <li key={item.id} className="py-2">
                      <p className="font-medium">
                        {humanise(item.category)}
                        {item.concern && (
                          <Badge tone="warning" className="ml-2">
                            Needs attention
                          </Badge>
                        )}
                      </p>
                      <p>{item.note}</p>
                      <p className="text-muted-foreground">
                        {item.recordedBy} · {formatDateTime(item.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Panel>
      )}
      {observing && (
        <ObservationDialog
          residentId={residentId}
          name={name}
          onClose={() => setObserving(false)}
        />
      )}
    </div>
  );
}

const LEVELS = [
  ['mobility', 'Mobility'],
  ['personalCare', 'Personal care'],
  ['continence', 'Continence'],
  ['eating', 'Eating'],
] as const;

export function ResidentAssessments({ residentId, closed }: Props) {
  const { can } = useUser();
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const assessments = useQuery({
    queryKey: ['care', 'assessments', residentId],
    queryFn: ({ signal }) =>
      getData<AssessmentEntry[]>(`/care/residents/${residentId}/assessments`, signal),
  });
  return (
    <Panel
      title="Care assessments"
      action={
        can('assessments.create') &&
        !closed && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            New assessment
          </Button>
        )
      }
    >
      <Loaded query={assessments}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No assessment recorded" />
          ) : (
            <ul aria-label="Care assessments" className="divide-y text-sm">
              {items.map((item) => (
                <li key={item.id} className="grid gap-1 py-3">
                  <p className="font-medium">
                    {humanise(item.kind)} · {formatDay(item.assessedOn)} · {item.assessedBy}
                  </p>
                  <p className="text-muted-foreground">
                    {LEVELS.map(([key, label]) => `${label}: ${humanise(item[key])}`).join(' · ')}
                  </p>
                  <p className="whitespace-pre-line">{item.summary}</p>
                  {item.recommendations && <p>Recommendations: {item.recommendations}</p>}
                  {item.nextDueOn && (
                    <p className="text-muted-foreground">Next due {formatDay(item.nextDueOn)}</p>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {adding && (
        <EntityDialog
          title="New care assessment"
          description="Assessments cannot be changed after saving."
          submitLabel="Save assessment"
          schema={assessmentRecordSchema}
          fields={[
            { name: 'kind', label: 'Type', type: 'select', options: choices(ASSESSMENT_KINDS) },
            { name: 'assessedOn', label: 'Date', type: 'date' },
            ...LEVELS.map(([name, label]) => ({
              name,
              label,
              type: 'select' as const,
              options: choices(SUPPORT_LEVELS),
            })),
            { name: 'summary', label: 'Findings', type: 'textarea' },
            { name: 'recommendations', label: 'Recommendations', type: 'textarea' },
            { name: 'nextDueOn', label: 'Next assessment due', type: 'date' },
          ]}
          defaults={{
            kind: 'PERIODIC',
            assessedOn: today(),
            mobility: 'SOME_HELP',
            personalCare: 'SOME_HELP',
            continence: 'INDEPENDENT',
            eating: 'INDEPENDENT',
            summary: '',
            recommendations: '',
            nextDueOn: '',
          }}
          onSubmit={(body) =>
            save('POST', `/care/residents/${residentId}/assessments`, body, 'Assessment saved.')
          }
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}
