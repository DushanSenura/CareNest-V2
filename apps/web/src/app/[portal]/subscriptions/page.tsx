'use client';

import type { OrganizationSubscriptionSummary, PlanSummary } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { createPlanSchema, updatePlanSchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { SubscriptionDialog, usageText } from '@/features/platform/subscription-dialog';
import { usePageParams } from '@/hooks/use-new-param';
import { humanise } from '@/lib/format';

const limitFields: FieldConfig[] = [
  { name: 'name', label: 'Name' },
  { name: 'description', label: 'Description' },
  { name: 'monthlyPrice', label: 'Monthly price' },
  { name: 'currency', label: 'Currency', hint: 'Three letters, for example USD or LKR.' },
  { name: 'maxFacilities', label: 'Facility limit', type: 'number', hint: 'Empty means no limit.' },
  { name: 'maxUsers', label: 'Active account limit', type: 'number' },
  {
    name: 'maxResidents',
    label: 'Resident limit',
    type: 'number',
    hint: 'Applied when an admission is approved.',
  },
  { name: 'maxStorageGb', label: 'Storage limit (GB)', type: 'number', hint: 'Recorded only.' },
];

const planDefaults = (plan?: PlanSummary) => ({
  name: plan?.name ?? '',
  description: plan?.description ?? '',
  monthlyPrice: plan?.monthlyPrice ?? '',
  currency: plan?.currency ?? 'USD',
  maxFacilities: plan?.maxFacilities ?? null,
  maxUsers: plan?.maxUsers ?? null,
  maxResidents: plan?.maxResidents ?? null,
  maxStorageGb: plan?.maxStorageGb ?? null,
});

function Subscriptions() {
  const save = useSave();
  const { href } = useUser();
  const params = usePageParams();
  const [selected, setSelected] = useState<PlanSummary | 'new' | null>(null);
  // `?new=plan` is the dashboard's shortcut to the form.
  const plan = params.creating === 'plan' ? 'new' : selected;
  const setPlan = (next: PlanSummary | 'new' | null) => {
    setSelected(next);
    if (params.creating) params.clear();
  };
  const [assigning, setAssigning] = useState<OrganizationSubscriptionSummary | null>(null);
  return (
    <div className="grid gap-8">
      <ResourceList<OrganizationSubscriptionSummary>
        title="Subscriptions"
        path="subscriptions/organizations"
        searchLabel="Search organizations"
        renderItem={(item) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{item.name}</p>
              <p className="text-muted-foreground">
                {item.current ? item.current.plan.name : 'No subscription'} · {usageText(item)}
              </p>
              {item.current?.endsOn && (
                <p className="text-muted-foreground">Ends {item.current.endsOn}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {item.current && (
                <Badge tone={item.current.status === 'CANCELLED' ? 'neutral' : 'success'}>
                  {humanise(item.current.status)}
                </Badge>
              )}
              {item.expiry !== 'NONE' && (
                <Badge tone="warning">{item.expiry === 'GRACE' ? 'Grace period' : 'Lapsed'}</Badge>
              )}
              <Link
                href={`${href('subscriptions')}/${item.id}`}
                aria-label={`Billing of ${item.name}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                Billing
              </Link>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Change subscription of ${item.name}`}
                onClick={() => setAssigning(item)}
              >
                Change
              </Button>
            </div>
          </>
        )}
      />
      <ResourceList<PlanSummary>
        title="Subscription plans"
        headingLevel="h2"
        path="subscriptions/plans"
        searchLabel="Search plans"
        create={{ label: 'New plan', onClick: () => setPlan('new') }}
        renderItem={(item) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{item.name}</p>
              <p className="text-muted-foreground">
                {item.currency} {item.monthlyPrice} a month · {item.maxFacilities ?? 'Unlimited'}{' '}
                facilities · {item.maxUsers ?? 'unlimited'} accounts · {item.subscribers}{' '}
                subscribers
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!item.active && <Badge>Retired</Badge>}
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Edit ${item.name}`}
                onClick={() => setPlan(item)}
              >
                Edit
              </Button>
            </div>
          </>
        )}
      />
      <p className="text-sm text-muted-foreground">
        Platform invoices and payments are recorded by hand. No payment provider is connected.
      </p>

      {plan === 'new' && (
        <EntityDialog
          title="New plan"
          submitLabel="Create plan"
          schema={createPlanSchema}
          fields={[{ name: 'code', label: 'Code' }, ...limitFields]}
          defaults={{ code: '', ...planDefaults() }}
          onSubmit={(body) => save('POST', '/subscriptions/plans', body, 'Plan created.')}
          onClose={() => setPlan(null)}
        />
      )}
      {plan && plan !== 'new' && (
        <EntityDialog
          title="Edit plan"
          description="New limits apply to additions made from now on."
          submitLabel="Save plan"
          schema={updatePlanSchema}
          fields={[
            ...limitFields,
            {
              name: 'active',
              label: 'Availability',
              type: 'boolean',
              options: [
                { value: 'true', label: 'Available' },
                { value: 'false', label: 'Retired' },
              ],
            },
          ]}
          defaults={{ ...planDefaults(plan), active: plan.active, version: plan.version }}
          onSubmit={(body) => save('PATCH', `/subscriptions/plans/${plan.id}`, body, 'Plan saved.')}
          onClose={() => setPlan(null)}
        />
      )}
      {assigning && (
        <SubscriptionDialog subscription={assigning} onClose={() => setAssigning(null)} />
      )}
    </div>
  );
}

export default function SubscriptionsPage() {
  return (
    <RequireAccess anyOf={['subscriptions.manage']}>
      <Subscriptions />
    </RequireAccess>
  );
}
