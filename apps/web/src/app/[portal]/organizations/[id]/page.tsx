'use client';

import type {
  FacilitySummary,
  OrganizationSubscriptionDetail,
  OrganizationSummary,
  UserSummary,
} from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ArchiveButton } from '@/features/organizations/archive';
import { StatusBadge } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { SubscriptionDialog, usageText } from '@/features/platform/subscription-dialog';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

function Organization() {
  const { id } = useParams<{ id: string }>();
  const { can, href } = useUser();
  const [changing, setChanging] = useState(false);
  const organization = useQuery({
    queryKey: ['organizations', id],
    queryFn: ({ signal }) => getData<OrganizationSummary>(`/organizations/${id}`, signal),
  });
  const facilities = useQuery({
    queryKey: ['facilities', 'of', id],
    queryFn: ({ signal }) =>
      getData<FacilitySummary[]>(`/facilities?organizationId=${id}&pageSize=100`, signal),
  });
  const administrators = useQuery({
    queryKey: ['users', 'administrators', id],
    queryFn: ({ signal }) =>
      getData<UserSummary[]>(`/users?organizationId=${id}&role=ADMIN&pageSize=100`, signal),
  });
  const subscription = useQuery({
    queryKey: ['subscriptions/organizations', id],
    enabled: can('subscriptions.manage'),
    queryFn: ({ signal }) =>
      getData<OrganizationSubscriptionDetail>(`/subscriptions/organizations/${id}`, signal),
  });

  return (
    <div className="grid gap-5">
      <Link
        href={href('organizations')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All organizations
      </Link>
      <Loaded query={organization}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <PageTitle title={data.name} description={data.slug} />
              <StatusBadge status={data.status} />
              {data.archivedAt && <Badge tone="warning">Archived</Badge>}
              <ArchiveButton kind="organization" unit={data} />
            </div>
            <Panel title="Contact">
              <p className="text-sm">
                {[data.addressLine, data.contactEmail, data.contactPhone]
                  .filter(Boolean)
                  .join(' · ') || 'No contact details recorded.'}
              </p>
            </Panel>
          </>
        )}
      </Loaded>

      {can('subscriptions.manage') && (
        <Panel
          title="Subscription"
          action={
            subscription.data && (
              <Button variant="secondary" size="sm" onClick={() => setChanging(true)}>
                Change subscription
              </Button>
            )
          }
        >
          <Loaded query={subscription}>
            {(data) => (
              <div className="grid gap-2 text-sm">
                <p className="font-medium">
                  {data.current
                    ? `${data.current.plan.name} · ${humanise(data.current.status)}`
                    : 'No subscription'}
                </p>
                <p className="text-muted-foreground">{usageText(data)}</p>
                {data.history.length > 0 && (
                  <ul className="divide-y" aria-label="Subscription history">
                    {data.history.map((record) => (
                      <li key={record.id} className="py-1.5">
                        {record.plan.name} · {humanise(record.status)} · {record.startsOn} to{' '}
                        {record.endsOn ?? 'open-ended'}
                        {record.supersededAt ? ' · replaced' : ' · current'}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Loaded>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Facilities">
          <Loaded query={facilities}>
            {(data) =>
              data.length === 0 ? (
                <p className="text-sm text-muted-foreground">No facilities yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {data.map((facility) => (
                    <li key={facility.id} className="flex justify-between gap-2 py-2">
                      <span>
                        {facility.name} · {facility.branchCount} branches
                      </span>
                      <StatusBadge status={facility.status} />
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Panel>
        <Panel
          title="Administrators"
          action={
            <Link
              href={`${href('users')}?new=account`}
              className="text-sm font-medium text-primary underline"
            >
              Add an account
            </Link>
          }
        >
          <Loaded query={administrators}>
            {(data) =>
              data.length === 0 ? (
                <p className="text-sm text-muted-foreground">No administrators yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {data.map((user) => (
                    <li key={user.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="break-all">
                        {user.firstName} {user.lastName} · {user.email}
                      </span>
                      <StatusBadge status={user.status} />
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Panel>
      </div>
      {changing && subscription.data && (
        <SubscriptionDialog subscription={subscription.data} onClose={() => setChanging(false)} />
      )}
    </div>
  );
}

export default function OrganizationPage() {
  return (
    <RequireAccess anyOf={['organizations.manage']}>
      <Organization />
    </RequireAccess>
  );
}
