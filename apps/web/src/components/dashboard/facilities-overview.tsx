import type { FacilitySummary } from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import { Building } from 'lucide-react';
import Link from 'next/link';
import { StatusBadge } from '@/features/organizations/shared';

export function FacilitiesOverview({
  facilities,
  listHref,
}: {
  facilities: FacilitySummary[];
  listHref: string;
}) {
  if (facilities.length === 0) return <EmptyState icon={Building} title="No facilities yet" />;
  return (
    <ul aria-label="Facilities preview" className="divide-y">
      {facilities.map((facility) => (
        <li key={facility.id}>
          <Link
            href={`${listHref}?q=${encodeURIComponent(facility.name)}`}
            className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-primary/5"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-mint text-primary">
              <Building aria-hidden className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{facility.name}</span>
              <span className="block text-xs text-muted-foreground">
                {facility.organizationName} · {facility.branchCount}{' '}
                {facility.branchCount === 1 ? 'branch' : 'branches'}
                {facility.capacity !== null && ` · capacity ${facility.capacity}`}
              </span>
            </span>
            <StatusBadge status={facility.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
