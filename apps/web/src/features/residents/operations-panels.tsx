'use client';

import type { FacilityCapacity, OccupancyReport, OperationsSummary } from '@carenest/types';
import { Badge, EmptyState } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Building } from 'lucide-react';
import Link from 'next/link';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { StatusBadge } from '@/features/organizations/shared';
import { Panel, PanelLink } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export function useOperationsSummary(enabled = true) {
  return useQuery({
    queryKey: ['operations', 'summary'],
    enabled,
    queryFn: ({ signal }) => getData<OperationsSummary>('/operations/summary', signal),
  });
}

function occupancy({ occupied, capacity }: FacilityCapacity): string {
  if (occupied === null) return capacity === null ? 'No capacity recorded' : `Capacity ${capacity}`;
  if (capacity === null) return `${occupied} residents`;
  return `${occupied} of ${capacity} places taken · ${Math.max(0, capacity - occupied)} free`;
}

const counted = (value: number, one: string, many = `${one}s`) =>
  `${value} ${value === 1 ? one : many}`;

/** Places per facility. A bar appears only when both numbers are known. */
export function CapacityList({
  facilities,
  linked,
}: {
  facilities: FacilityCapacity[];
  linked: boolean;
}) {
  const { href } = useUser();
  if (facilities.length === 0) return <EmptyState icon={Building} title="No facilities yet" />;
  return (
    <ul aria-label="Capacity by facility" className="divide-y">
      {facilities.map((facility) => (
        <li key={facility.id} className="grid gap-1.5 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {linked ? (
              <Link
                href={`${href('facilities')}/${facility.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {facility.name}
              </Link>
            ) : (
              <span className="font-medium">{facility.name}</span>
            )}
            <span className="flex flex-wrap gap-2">
              {!facility.admissionsOpen && <Badge tone="warning">Admissions closed</Badge>}
              <StatusBadge status={facility.status} />
            </span>
          </div>
          {facility.occupied !== null && !!facility.capacity && (
            <span aria-hidden className="h-2 overflow-hidden rounded-full bg-foreground/10">
              <span
                className="block h-full rounded-full bg-primary"
                style={{
                  width: `${Math.min(100, (facility.occupied / facility.capacity) * 100)}%`,
                }}
              />
            </span>
          )}
          <p className="text-muted-foreground">
            {occupancy(facility)}
            {!!facility.awaitingAdmission && ` · ${facility.awaitingAdmission} awaiting admission`}
            {` · ${counted(facility.branches, 'branch', 'branches')}`}
            {` · ${counted(facility.departments, 'department')} · ${counted(facility.services, 'service')}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

function BedPanel() {
  const { href } = useUser();
  const report = useQuery({
    queryKey: ['accommodation', 'occupancy', 'all'],
    queryFn: ({ signal }) => getData<OccupancyReport>('/accommodation/occupancy', signal),
  });
  const sum = (key: 'beds' | 'occupied' | 'reserved' | 'available') =>
    report.data?.facilities.reduce((total, facility) => total + facility.totals[key], 0) ?? 0;
  if (!report.data || sum('beds') === 0) return null;
  return (
    <Panel title="Beds today" action={<PanelLink href={href('occupancy')}>Occupancy</PanelLink>}>
      <Figures
        items={[
          ['Beds', sum('beds')],
          ['Occupied', sum('occupied')],
          ['Reserved', sum('reserved')],
          ['Available', sum('available')],
        ]}
      />
    </Panel>
  );
}

/** The home page of roles that run facilities or admissions. */
export function OperationsPanels({ data }: { data: OperationsSummary }) {
  const { can, href } = useUser();
  const manages = can('facilities.read') || can('branches.read');
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
        <Panel
          title="Capacity"
          action={manages && <PanelLink href={href('capacity')}>Capacity overview</PanelLink>}
        >
          <CapacityList facilities={data.capacity.slice(0, 5)} linked={manages} />
        </Panel>
        {data.staff && data.staff.length > 0 && (
          <Panel title="Staff by role">
            <ul aria-label="Staff by role" className="grid gap-x-6 text-sm sm:grid-cols-2">
              {data.staff.map((row) => (
                <li key={row.role} className="flex justify-between gap-2 border-b py-1.5">
                  <span>{roleLabel(row.role)}</span>
                  <span className="font-semibold tabular-nums">{row.accounts}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
      <div className="grid gap-4">
        {can('rooms.read') && <BedPanel />}
        {data.admissions && (
          <Panel
            title="Admissions"
            action={<PanelLink href={href('admissions')}>Applications</PanelLink>}
          >
            <Figures
              items={[
                ['Open enquiries', data.admissions.openEnquiries ?? 0],
                ...data.admissions.applications.map(
                  (row) => [humanise(row.status), row.count] as [string, number],
                ),
              ]}
            />
          </Panel>
        )}
        {data.residents && data.residents.length > 0 && (
          <Panel
            title="Residents by status"
            action={<PanelLink href={href('residents')}>Residents</PanelLink>}
          >
            <Figures items={data.residents.map((row) => [humanise(row.status), row.count])} />
          </Panel>
        )}
      </div>
    </div>
  );
}
