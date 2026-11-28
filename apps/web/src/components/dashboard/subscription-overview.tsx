import type { PlatformOverview } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import { CreditCard, Plus } from 'lucide-react';
import Link from 'next/link';
import { Figures } from './figures';

export function SubscriptionOverview({
  summary,
  plans,
  createHref,
}: {
  summary: PlatformOverview['subscriptionSummary'];
  plans: PlatformOverview['subscriptions'];
  /** Omitted when the person may not create plans. */
  createHref?: string;
}) {
  if (plans.length === 0) {
    return (
      <EmptyState
        icon={CreditCard}
        title="No subscription plans yet"
        description="Create a plan to set limits for organizations."
        className="py-4"
        action={
          createHref && (
            <Button asChild size="sm">
              <Link href={createHref}>
                <Plus aria-hidden />
                Create plan
              </Link>
            </Button>
          )
        }
      />
    );
  }
  return (
    <>
      <Figures
        items={[
          ['Active plans', summary.activePlans],
          ['Active subscriptions', summary.active],
          ['On trial', summary.trial],
          ['Expiring or expired', summary.expiring],
          ['Without a plan', summary.organizationsWithoutPlan],
        ]}
      />
      <ul aria-label="Organizations by plan" className="mt-3 divide-y border-t text-sm">
        {plans.map((plan) => (
          <li key={plan.plan} className="flex justify-between gap-2 py-1.5">
            <span className="truncate">{plan.plan}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {plan.organizations} {plan.organizations === 1 ? 'organization' : 'organizations'}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
