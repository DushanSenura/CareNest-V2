'use client';

import type { OrganizationSubscriptionSummary, PlanSummary } from '@carenest/types';
import { assignSubscriptionSchema } from '@carenest/validation';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useOptions } from '@/components/tables/resource-list';
import { useSave } from '@/features/organizations/shared';

export function SubscriptionDialog({
  subscription,
  onClose,
}: {
  subscription: OrganizationSubscriptionSummary;
  onClose: () => void;
}) {
  const save = useSave();
  const plans = useOptions<PlanSummary>('subscriptions/plans');
  const current = subscription.current;
  return (
    <EntityDialog
      title={`Subscription for ${subscription.name}`}
      description="Saving adds a new record. Earlier records are kept as history."
      submitLabel="Save subscription"
      schema={assignSubscriptionSchema}
      fields={[
        {
          name: 'planId',
          label: 'Plan',
          type: 'select',
          placeholder: 'Choose a plan',
          options: (plans.data ?? [])
            .filter((plan) => plan.active || plan.id === current?.plan.id)
            .map((plan) => ({ value: plan.id, label: plan.name })),
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { value: 'TRIAL', label: 'Trial' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ],
        },
        { name: 'startsOn', label: 'Start date', type: 'date' },
        { name: 'endsOn', label: 'End date', type: 'date', hint: 'Leave empty if open-ended.' },
      ]}
      defaults={{
        planId: current?.plan.id ?? null,
        status: current?.status ?? 'ACTIVE',
        startsOn: current?.startsOn ?? new Date().toISOString().slice(0, 10),
        endsOn: current?.endsOn ?? '',
      }}
      onSubmit={(body) =>
        save('PUT', `/subscriptions/organizations/${subscription.id}`, body, 'Subscription saved.')
      }
      onClose={onClose}
    />
  );
}

export function usageText(subscription: OrganizationSubscriptionSummary): string {
  const of = (used: number, limit: number | null) =>
    limit === null ? used : `${used} of ${limit}`;
  const { usage, limits } = subscription;
  return `${of(usage.facilities, limits.facilities)} facilities · ${of(usage.users, limits.users)} active accounts · ${of(usage.residents, limits.residents)} residents`;
}
