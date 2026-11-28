'use client';

import type { RehabPlanSummary } from '@carenest/types';
import { Badge } from '@carenest/ui';
import { createRehabPlanSchema, REHAB_PLAN_STATUSES } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { type ResidentRef, State, useResidentField } from '@/features/clinical/shared';
import { choices, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { api, send } from '@/lib/api';

function NewPlanDialog({ residentId, onClose }: { residentId?: string; onClose: () => void }) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const resident = useResidentField(residentId, true);
  const [review] = useState(() =>
    new Date(Date.now() + 42 * 86_400_000).toISOString().slice(0, 10),
  );
  const [chosen, setChosen] = useState(residentId ?? '');
  const earlier = useQuery({
    queryKey: ['rehab/plans', 'copy', chosen],
    enabled: !!chosen,
    queryFn: async ({ signal }) =>
      (
        await api.request<RehabPlanSummary[]>(`/rehab/plans?residentId=${chosen}&pageSize=50`, {
          signal,
        })
      ).data,
  });
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="New rehabilitation plan"
      description="Saved as a draft. Add goals and exercises, then start it."
      submitLabel="Create draft"
      schema={createRehabPlanSchema}
      fields={[
        ...resident.field,
        {
          name: 'copyFromId',
          label: 'Copy goals and exercises from',
          type: 'select',
          placeholder: 'Start empty',
          options: (earlier.data ?? []).map((plan) => ({
            value: plan.id,
            label: `${plan.title} (${formatDay(plan.startsOn)})`,
          })),
        },
        { name: 'title', label: 'Plan title' },
        { name: 'startsOn', label: 'Start date', type: 'date' },
        { name: 'reviewOn', label: 'Review date', type: 'date' },
        { name: 'precautions', label: 'Precautions', type: 'textarea' },
      ]}
      defaults={{
        ...resident.defaults,
        copyFromId: null,
        title: 'Rehabilitation plan',
        startsOn: today(),
        reviewOn: review,
        precautions: '',
      }}
      onValuesChange={(values) => setChosen((values.residentId as string | null) ?? '')}
      onSubmit={async (body) => {
        const created = await send<{ id: string }>('POST', '/rehab/plans', body);
        toast.success('Draft created.');
        await queryClient.invalidateQueries({ queryKey: ['rehab/plans'] });
        router.push(`${href('rehab-plans')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}

export function RehabPlansList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<RehabPlanSummary>
        title="Rehabilitation plans"
        headingLevel={headingLevel}
        path="rehab/plans"
        searchLabel="Search by resident"
        filters={{ status, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(REHAB_PLAN_STATUSES)}
          />
        }
        create={
          can('rehabilitation.manage') && resident?.open !== false
            ? { label: 'New plan', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('rehab-plans')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.title}
                {!resident && `: ${item.resident.name}`}
              </Link>
              <p className="text-muted-foreground">
                From {formatDay(item.startsOn)} · review {formatDay(item.reviewOn)} ·{' '}
                {item.createdBy}
              </p>
            </div>
            <span className="flex gap-2">
              {item.reviewOverdue && <Badge tone="danger">Review overdue</Badge>}
              <State value={item.status} />
            </span>
          </div>
        )}
      />
      {creating && <NewPlanDialog residentId={resident?.id} onClose={() => setCreating(false)} />}
    </>
  );
}
