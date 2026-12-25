'use client';

import type {
  BranchSummary,
  DepartmentSummary,
  FacilityServiceSummary,
  FacilitySettingsDetail,
  FacilitySummary,
} from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { facilitySettingsSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ArchiveButton } from '@/features/organizations/archive';
import { StatusBadge, useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel, PanelLink } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { getData } from '@/lib/api';

function Names({
  items,
  empty,
}: {
  items: { id: string; name: string; status: BranchSummary['status'] }[];
  empty: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y text-sm">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-2 py-2">
          <span>{item.name}</span>
          <StatusBadge status={item.status} />
        </li>
      ))}
    </ul>
  );
}

function Settings({ facilityId }: { facilityId: string }) {
  const { can, user } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState(false);
  const settings = useQuery({
    queryKey: ['operations', 'settings', facilityId],
    queryFn: ({ signal }) =>
      getData<FacilitySettingsDetail>(`/operations/facilities/${facilityId}/settings`, signal),
  });
  const editable = can('facility_settings.manage') && !user.assignment.branch;
  return (
    <Panel
      title="Operating settings"
      action={
        editable &&
        settings.data && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Edit settings
          </Button>
        )
      }
    >
      <Loaded query={settings}>
        {(data) => (
          <>
            <Facts
              items={[
                ['New admissions', data.admissionsOpen ? 'Open' : 'Closed'],
                [
                  'Visiting hours',
                  data.visitingFrom && `${data.visitingFrom} to ${data.visitingTo}`,
                ],
                [
                  'Morning session',
                  data.morningFrom ? `${data.morningFrom} to ${data.morningTo}` : '06:00 to 11:59',
                ],
                [
                  'Afternoon round',
                  data.afternoonFrom
                    ? `${data.afternoonFrom} to ${data.afternoonTo}`
                    : '12:00 to 16:59',
                ],
                [
                  'Evening round',
                  data.eveningFrom ? `${data.eveningFrom} to ${data.eveningTo}` : '17:00 to 20:59',
                ],
                [
                  'Night round',
                  data.nightFrom ? `${data.nightFrom} to ${data.nightTo}` : '21:00 to 05:59',
                ],
                ['Emergency phone', data.emergencyPhone],
                ['Operating notes', data.operatingNotes],
              ]}
            />
            {editing && (
              <EntityDialog
                title="Operating settings"
                description="Visiting hours are in the facility’s time zone."
                submitLabel="Save settings"
                schema={facilitySettingsSchema}
                fields={[
                  {
                    name: 'admissionsOpen',
                    label: 'New admissions',
                    type: 'boolean',
                    options: [
                      { value: 'true', label: 'Open' },
                      { value: 'false', label: 'Closed' },
                    ],
                  },
                  { name: 'visitingFrom', label: 'Visiting from', hint: 'For example 09:00' },
                  { name: 'visitingTo', label: 'Visiting until', hint: 'For example 18:00' },
                  {
                    name: 'morningFrom',
                    label: 'Morning session from',
                    hint: 'Empty keeps 06:00',
                  },
                  {
                    name: 'morningTo',
                    label: 'Morning session until',
                    hint: 'Empty keeps 11:59',
                  },
                  {
                    name: 'afternoonFrom',
                    label: 'Afternoon round from',
                    hint: 'Empty keeps 12:00',
                  },
                  {
                    name: 'afternoonTo',
                    label: 'Afternoon round until',
                    hint: 'Empty keeps 16:59',
                  },
                  { name: 'eveningFrom', label: 'Evening round from', hint: 'Empty keeps 17:00' },
                  { name: 'eveningTo', label: 'Evening round until', hint: 'Empty keeps 20:59' },
                  { name: 'nightFrom', label: 'Night round from', hint: 'Empty keeps 21:00' },
                  {
                    name: 'nightTo',
                    label: 'Night round until',
                    hint: 'Empty keeps 05:59. It may be after midnight.',
                  },
                  { name: 'emergencyPhone', label: 'Emergency phone', type: 'tel' },
                  { name: 'operatingNotes', label: 'Operating notes', type: 'textarea' },
                ]}
                defaults={{
                  admissionsOpen: data.admissionsOpen,
                  visitingFrom: data.visitingFrom ?? '',
                  visitingTo: data.visitingTo ?? '',
                  morningFrom: data.morningFrom ?? '',
                  morningTo: data.morningTo ?? '',
                  afternoonFrom: data.afternoonFrom ?? '',
                  afternoonTo: data.afternoonTo ?? '',
                  eveningFrom: data.eveningFrom ?? '',
                  eveningTo: data.eveningTo ?? '',
                  nightFrom: data.nightFrom ?? '',
                  nightTo: data.nightTo ?? '',
                  emergencyPhone: data.emergencyPhone ?? '',
                  operatingNotes: data.operatingNotes ?? '',
                  version: data.version,
                }}
                onSubmit={(body) =>
                  save(
                    'PUT',
                    `/operations/facilities/${facilityId}/settings`,
                    body,
                    'Settings saved.',
                  )
                }
                onClose={() => setEditing(false)}
              />
            )}
          </>
        )}
      </Loaded>
    </Panel>
  );
}

function Facility() {
  const { id } = useParams<{ id: string }>();
  const { can, href, user } = useUser();
  // Closing a whole facility takes authority over the whole organization.
  const mayArchive = can('facilities.manage') && !user.assignment.facility;
  const facility = useQuery({
    queryKey: ['facilities', id],
    enabled: can('facilities.read'),
    queryFn: ({ signal }) => getData<FacilitySummary>(`/facilities/${id}`, signal),
  });
  const branches = useQuery({
    queryKey: ['branches', 'of', id],
    queryFn: ({ signal }) =>
      getData<BranchSummary[]>(`/branches?facilityId=${id}&pageSize=100`, signal),
  });
  const departments = useQuery({
    queryKey: ['operations', 'departments', id],
    queryFn: ({ signal }) =>
      getData<DepartmentSummary[]>(`/operations/departments?facilityId=${id}&pageSize=100`, signal),
  });
  const services = useQuery({
    queryKey: ['operations', 'services', id],
    queryFn: ({ signal }) =>
      getData<FacilityServiceSummary[]>(
        `/operations/services?facilityId=${id}&pageSize=100`,
        signal,
      ),
  });

  return (
    <div className="grid gap-4">
      <Link
        href={href('facilities')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All facilities
      </Link>
      <Loaded query={facility}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <PageTitle
                title={data.name}
                description={`${data.code} · ${data.organizationName}`}
              />
              <StatusBadge status={data.status} />
              {data.archivedAt && <Badge tone="warning">Archived</Badge>}
              {mayArchive && <ArchiveButton kind="facility" unit={data} />}
            </div>
            <Panel title="Details">
              <Facts
                items={[
                  ['Address', data.addressLine],
                  ['Time zone', data.timezone],
                  ['Resident capacity', data.capacity?.toString()],
                  ['Contact', [data.contactEmail, data.contactPhone].filter(Boolean).join(' · ')],
                ]}
              />
            </Panel>
          </>
        )}
      </Loaded>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Settings facilityId={id} />
        <Panel title="Branches">
          <Loaded query={branches}>
            {(items) => <Names items={items} empty="No branches yet." />}
          </Loaded>
        </Panel>
        <Panel
          title="Departments"
          action={<PanelLink href={href('departments')}>Manage</PanelLink>}
        >
          <Loaded query={departments}>
            {(items) => <Names items={items} empty="No departments yet." />}
          </Loaded>
        </Panel>
        <Panel title="Services" action={<PanelLink href={href('services')}>Manage</PanelLink>}>
          <Loaded query={services}>
            {(items) => <Names items={items} empty="No services yet." />}
          </Loaded>
        </Panel>
      </div>
    </div>
  );
}

export default function FacilityPage() {
  return (
    <RequireAccess anyOf={['facilities.read']}>
      <Facility />
    </RequireAccess>
  );
}
