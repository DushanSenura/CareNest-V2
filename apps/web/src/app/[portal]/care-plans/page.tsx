'use client';

import type { CarePlanSummary } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { PLAN_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { NewPlanDialog } from '@/features/care/new-plan-dialog';
import { PlanBadge, planStatusLabel } from '@/features/care/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { FilterSelect, formatDay } from '@/features/residents/shared';

function CarePlans() {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button asChild variant="secondary">
          <Link href={href('care-plans/support-plan')}>Interim support plans</Link>
        </Button>
      </div>
      <ResourceList<CarePlanSummary>
        title="Care plans"
        path="care/plans"
        searchLabel="Search by resident or title"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={PLAN_STATUSES.map((value) => ({ value, label: planStatusLabel(value) }))}
          />
        }
        create={
          can('care_plans.create')
            ? { label: 'New care plan', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(plan) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{plan.resident.name}</p>
              <p className="text-muted-foreground">
                {plan.title} · version {plan.revision} · review {formatDay(plan.reviewOn)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {plan.reviewOverdue && <Badge tone="danger">Review overdue</Badge>}
              <PlanBadge status={plan.status} />
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`${href('care-plans')}/${plan.id}`}
                  aria-label={`Open plan of ${plan.resident.name}, version ${plan.revision}`}
                >
                  Open
                </Link>
              </Button>
            </div>
          </>
        )}
      />
      {creating && <NewPlanDialog onClose={() => setCreating(false)} />}
    </>
  );
}

export default function CarePlansPage() {
  return (
    <RequireAccess anyOf={['care_plans.read']}>
      <CarePlans />
    </RequireAccess>
  );
}
