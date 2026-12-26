'use client';

import type {
  ActivityDetail,
  ActivityEntry,
  ActivityOptions,
  EngagementProfile,
  ParticipantEntry,
} from '@carenest/types';
import { Button, EmptyState, SelectField } from '@carenest/ui';
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_STATUSES,
  activityProfileSchema,
  activityRestrictionSchema,
  closeActivitySchema,
  createActivitySchema,
  ENGAGEMENT_LEVELS,
  enrolSchema,
  liftRestrictionSchema,
  PARTICIPATION_STATUSES,
  participationSchema,
  updateActivitySchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

export function useActivityOptions(enabled = true) {
  return useQuery({
    queryKey: ['activities', 'options'],
    enabled,
    queryFn: ({ signal }) => getData<ActivityOptions>('/activities/options', signal),
  });
}

const shape = {
  title: z.string(),
  category: z.string(),
  description: z.string(),
  activityDate: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  location: z.string(),
  capacity: z.number().nullable(),
  resources: z.string(),
  leaderId: z.string().nullable(),
  assistantIds: z.array(z.string()),
};

function ActivityDialog({ activity, onClose }: { activity?: ActivityEntry; onClose: () => void }) {
  const save = useSave();
  const options = useActivityOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, staff } = options.data;
  const fields: FieldConfig[] = [
    ...(activity
      ? []
      : [
          {
            name: 'facilityId',
            label: 'Facility',
            type: 'select' as const,
            placeholder: 'Choose a facility',
            options: facilities.map((f) => ({ value: f.id, label: f.name })),
            resets: ['leaderId'],
          },
        ]),
    { name: 'title', label: 'Title' },
    { name: 'category', label: 'Kind', type: 'select', options: choices(ACTIVITY_CATEGORIES) },
    { name: 'activityDate', label: 'Date', type: 'date' },
    { name: 'startTime', label: 'Starts', type: 'time' },
    { name: 'endTime', label: 'Ends', type: 'time' },
    { name: 'location', label: 'Location' },
    { name: 'capacity', label: 'Places', type: 'number', hint: 'Leave empty for no limit.' },
    {
      name: 'leaderId',
      label: 'Led by',
      type: 'select',
      placeholder: 'Not assigned',
      options: (values) => {
        const place = activity?.facility.id ?? (values.facilityId as string | null);
        return staff
          .filter((p) => p.facilityId === null || p.facilityId === place)
          .map((p) => ({ value: p.id, label: p.name }));
      },
    },
    {
      name: 'assistantIds',
      label: 'Also helping',
      type: 'checks',
      options: (values) => {
        const place = activity?.facility.id ?? (values.facilityId as string | null);
        return staff
          .filter((p) => p.facilityId === null || p.facilityId === place)
          .map((p) => ({ value: p.id, label: p.name }));
      },
    },
    { name: 'resources', label: 'Equipment and resources', type: 'textarea' },
    { name: 'description', label: 'Description', type: 'textarea' },
  ];
  const defaults = {
    title: activity?.title ?? '',
    category: activity?.category ?? 'SOCIAL',
    description: activity?.description ?? '',
    activityDate: activity?.activityDate ?? today(),
    startTime: activity?.startTime ?? '10:00',
    endTime: activity?.endTime ?? '11:00',
    location: activity?.location ?? '',
    capacity: activity?.capacity ?? null,
    resources: activity?.resources ?? '',
    leaderId: activity?.leader?.id ?? null,
    assistantIds: activity?.assistants.map((p) => p.id) ?? [],
  };
  return (
    <EntityDialog
      title={activity ? 'Edit activity' : 'Plan an activity'}
      submitLabel="Save activity"
      schema={
        activity
          ? formSchema({ ...shape, version: z.number() }, updateActivitySchema)
          : formSchema({ ...shape, facilityId: z.string().nullable() }, createActivitySchema)
      }
      fields={fields}
      defaults={
        activity
          ? { ...defaults, version: activity.version }
          : {
              ...defaults,
              facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
            }
      }
      onSubmit={(body) =>
        save(
          activity ? 'PUT' : 'POST',
          activity ? `/activities/${activity.id}` : '/activities',
          body,
          'Activity saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function ActivitiesList() {
  const { can, href } = useUser();
  const [when, setWhen] = useState('upcoming');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [planning, setPlanning] = useState(false);
  return (
    <>
      <ResourceList<ActivityEntry>
        title="Activities"
        headingLevel="h2"
        path="activities"
        searchLabel="Search by title"
        filters={{ when, status, category }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="When"
              value={when}
              onChange={setWhen}
              all="All dates"
              options={[
                { value: 'upcoming', label: 'Upcoming' },
                { value: 'past', label: 'Past' },
              ]}
            />
            <FilterSelect
              label="Kind"
              value={category}
              onChange={setCategory}
              all="Any kind"
              options={choices(ACTIVITY_CATEGORIES)}
            />
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(ACTIVITY_STATUSES)}
            />
          </div>
        }
        create={
          can('activities.manage')
            ? { label: 'Plan activity', onClick: () => setPlanning(true) }
            : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('activities')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.title}
              </Link>
              <p className="text-muted-foreground">
                {formatDay(item.activityDate)} {item.startTime} to {item.endTime} ·{' '}
                {humanise(item.category)} · {item.enrolled}
                {item.capacity ? ` of ${item.capacity}` : ''} on the list
                {item.location && ` · ${item.location}`} · {item.facility.name}
              </p>
            </div>
            <State value={item.status} />
          </div>
        )}
      />
      {planning && <ActivityDialog onClose={() => setPlanning(false)} />}
    </>
  );
}

function ParticipantDialog({
  activityId,
  participant,
  onClose,
}: {
  activityId: string;
  participant: ParticipantEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const attended = (values: Record<string, unknown>) => values.status !== 'ATTENDED';
  return (
    <EntityDialog
      title="Record participation"
      description={participant.resident.name}
      submitLabel="Save record"
      schema={formSchema(
        {
          status: z.string(),
          engagement: z.string().nullable(),
          enjoyment: z.string().nullable(),
          feedback: z.string(),
        },
        participationSchema,
        (values) => ({ ...values, enjoyment: values.enjoyment ?? '' }),
      )}
      fields={[
        {
          name: 'status',
          label: 'Participation',
          type: 'select',
          options: choices(PARTICIPATION_STATUSES),
        },
        {
          name: 'engagement',
          label: 'Engagement',
          type: 'select',
          placeholder: 'Not recorded',
          options: choices(ENGAGEMENT_LEVELS),
          hidden: attended,
        },
        {
          name: 'enjoyment',
          label: 'Resident’s own rating (1 to 5)',
          type: 'select',
          placeholder: 'Not asked',
          options: ['1', '2', '3', '4', '5'].map((value) => ({ value, label: value })),
          hidden: attended,
        },
        { name: 'feedback', label: 'Feedback', type: 'textarea' },
      ]}
      defaults={{
        status: participant.status,
        engagement: participant.engagement,
        enjoyment: participant.enjoyment ? String(participant.enjoyment) : null,
        feedback: participant.feedback ?? '',
      }}
      onSubmit={(values) => {
        const body = values as { enjoyment: string | null };
        return save(
          'PUT',
          `/activities/${activityId}/participants/${participant.resident.id}`,
          { ...body, enjoyment: body.enjoyment ?? '' },
          'Participation saved.',
        );
      }}
      onClose={onClose}
    />
  );
}

export function ActivityView({ activity }: { activity: ActivityDetail }) {
  const { can } = useUser();
  const save = useSave();
  const manages = can('activities.manage') && activity.status === 'PLANNED';
  const options = useActivityOptions(manages);
  const [open, setOpen] = useState<
    | { kind: 'edit' | 'enrol' }
    | { kind: 'close'; status: 'COMPLETED' | 'CANCELLED' }
    | { kind: 'record'; participant: ParticipantEntry }
    | null
  >(null);
  const close = () => setOpen(null);
  const listed = new Set(
    activity.participants
      .filter((p) => p.status !== 'WITHDRAWN' && p.status !== 'DECLINED')
      .map((p) => p.resident.id),
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={activity.title} description={humanise(activity.category)} />
        <State value={activity.status} />
      </div>
      {manages && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen({ kind: 'enrol' })}>Add resident</Button>
          <Button variant="secondary" onClick={() => setOpen({ kind: 'edit' })}>
            Edit activity
          </Button>
          <Button
            variant="secondary"
            onClick={() => setOpen({ kind: 'close', status: 'COMPLETED' })}
          >
            Complete
          </Button>
          <Button
            variant="secondary"
            onClick={() => setOpen({ kind: 'close', status: 'CANCELLED' })}
          >
            Cancel activity
          </Button>
        </div>
      )}
      <Panel title="Details">
        <Facts
          items={[
            [
              'When',
              `${formatDay(activity.activityDate)} ${activity.startTime} to ${activity.endTime}`,
            ],
            ['Facility', activity.facility.name],
            ['Location', activity.location],
            ['Led by', activity.leader?.name],
            ['Also helping', activity.assistants.map((p) => p.name).join(', ') || 'Nobody'],
            [
              'Places',
              activity.capacity ? `${activity.enrolled} of ${activity.capacity}` : 'No limit',
            ],
            ['Resources', activity.resources],
            ['Description', activity.description],
            ...(activity.outcome ? [['Outcome', activity.outcome] as [string, string]] : []),
          ]}
        />
      </Panel>
      <Panel title="Participants">
        {activity.participants.length === 0 ? (
          <EmptyState title="No one on the list" />
        ) : (
          <ul aria-label="Participants" className="divide-y text-sm">
            {activity.participants.map((participant) => (
              <li
                key={participant.resident.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0">
                  <p className="font-medium">{participant.resident.name}</p>
                  <p className="text-muted-foreground">
                    {participant.engagement && `${humanise(participant.engagement)} engagement · `}
                    {participant.enjoyment && `rated ${participant.enjoyment} of 5 · `}
                    {participant.feedback}
                  </p>
                </div>
                <span className="flex items-center gap-2">
                  <State value={participant.status} />
                  {manages && (
                    <Button
                      variant="secondary"
                      aria-label={`Record: ${participant.resident.name}`}
                      onClick={() => setOpen({ kind: 'record', participant })}
                    >
                      Record
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {open?.kind === 'edit' && <ActivityDialog activity={activity} onClose={close} />}
      {open?.kind === 'enrol' && options.data && (
        <EntityDialog
          title="Add resident"
          description="Preferences and clinical restrictions are checked."
          submitLabel="Add to list"
          schema={formSchema(
            { residentId: z.string().nullable(), preferenceOverride: z.string() },
            enrolSchema,
          )}
          fields={[
            {
              name: 'residentId',
              label: 'Resident',
              type: 'select',
              placeholder: 'Choose a resident',
              options: options.data.residents
                .filter((r) => r.facilityId === activity.facility.id && !listed.has(r.id))
                .map((r) => ({ value: r.id, label: r.name })),
            },
            {
              name: 'preferenceOverride',
              label: 'Reason, if they usually decline this kind',
              type: 'textarea',
            },
          ]}
          defaults={{ residentId: null, preferenceOverride: '' }}
          onSubmit={(body) =>
            save('POST', `/activities/${activity.id}/participants`, body, 'Resident added.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'record' && (
        <ParticipantDialog
          activityId={activity.id}
          participant={open.participant}
          onClose={close}
        />
      )}
      {open?.kind === 'close' && (
        <EntityDialog
          title={open.status === 'COMPLETED' ? 'Complete activity' : 'Cancel activity'}
          submitLabel="Confirm"
          schema={closeActivitySchema}
          fields={[
            {
              name: 'outcome',
              label: open.status === 'COMPLETED' ? 'How it went' : 'Why it is cancelled',
              type: 'textarea',
            },
          ]}
          defaults={{ status: open.status, outcome: '', version: activity.version }}
          onSubmit={(body) =>
            save('POST', `/activities/${activity.id}/closure`, body, 'Activity closed.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

/** What a resident enjoys, prefers to avoid, and may not do on clinical advice. */
export function EngagementProfilePanel({ residentId }: { residentId: string }) {
  const { can } = useUser();
  const save = useSave();
  const profile = useQuery({
    queryKey: ['activities', 'profile', residentId],
    queryFn: ({ signal }) =>
      getData<EngagementProfile>(`/activities/residents/${residentId}/profile`, signal),
  });
  const [open, setOpen] = useState<'preferences' | 'restrict' | { lift: string } | null>(null);
  const clinical =
    (can('care_plans.review') || can('medical_history.manage')) && can('residents.read');
  const close = () => setOpen(null);
  return (
    <Loaded query={profile}>
      {(data) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel
            title="Interests and preferences"
            action={
              can('activities.manage') && (
                <Button variant="secondary" onClick={() => setOpen('preferences')}>
                  Edit preferences
                </Button>
              )
            }
          >
            <Facts
              items={[
                ['Interests', data.interests],
                ['Prefers not to join', data.declines.map(humanise).join(', ') || 'Nothing noted'],
                ['Consent notes', data.consentNote],
              ]}
            />
          </Panel>
          <Panel
            title="Clinical restrictions"
            action={
              clinical && (
                <Button variant="secondary" onClick={() => setOpen('restrict')}>
                  Add restriction
                </Button>
              )
            }
          >
            {data.restrictions.length === 0 ? (
              <EmptyState title="No restriction recorded" />
            ) : (
              <ul aria-label="Activity restrictions" className="divide-y text-sm">
                {data.restrictions.map((row) => (
                  <li key={row.id} className="grid gap-1 py-2">
                    <p className="font-medium">{row.categories.map(humanise).join(', ')}</p>
                    <p>{row.reason}</p>
                    <p className="text-muted-foreground">
                      {row.approvedBy} · {formatDateTime(row.at)}
                    </p>
                    {row.lifted ? (
                      <p className="text-muted-foreground">
                        Lifted by {row.lifted.by}: {row.lifted.note}
                      </p>
                    ) : (
                      clinical && (
                        <Button
                          variant="secondary"
                          className="justify-self-start"
                          onClick={() => setOpen({ lift: row.id })}
                        >
                          Lift restriction
                        </Button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Recent participation" className="lg:col-span-2">
            {data.history.length === 0 ? (
              <EmptyState title="No activities yet" />
            ) : (
              <ul aria-label="Participation history" className="divide-y text-sm">
                {data.history.map((row) => (
                  <li key={row.activityId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      {formatDay(row.date)} · {row.title}
                    </span>
                    <State value={row.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {open === 'preferences' && (
            <EntityDialog
              title="Activity preferences"
              submitLabel="Save preferences"
              schema={formSchema(
                {
                  interests: z.string(),
                  declines: z.array(z.string()),
                  consentNote: z.string(),
                },
                activityProfileSchema,
              )}
              fields={[
                { name: 'interests', label: 'Interests', type: 'textarea' },
                {
                  name: 'declines',
                  label: 'Prefers not to join',
                  type: 'checks',
                  options: choices(ACTIVITY_CATEGORIES),
                },
                { name: 'consentNote', label: 'Consent notes', type: 'textarea' },
              ]}
              defaults={{
                interests: data.interests ?? '',
                declines: data.declines,
                consentNote: data.consentNote ?? '',
              }}
              onSubmit={(body) =>
                save(
                  'PUT',
                  `/activities/residents/${residentId}/profile`,
                  body,
                  'Preferences saved.',
                )
              }
              onClose={close}
            />
          )}
          {open === 'restrict' && (
            <EntityDialog
              title="Add clinical restriction"
              description="The resident is taken off planned activities of these kinds."
              submitLabel="Add restriction"
              schema={formSchema(
                { categories: z.array(z.string()), reason: z.string() },
                activityRestrictionSchema,
              )}
              fields={[
                {
                  name: 'categories',
                  label: 'Kinds of activity',
                  type: 'checks',
                  options: choices(ACTIVITY_CATEGORIES),
                },
                { name: 'reason', label: 'Clinical reason', type: 'textarea' },
              ]}
              defaults={{ categories: [], reason: '' }}
              onSubmit={(body) =>
                save(
                  'POST',
                  `/activities/residents/${residentId}/restrictions`,
                  body,
                  'Restriction added.',
                )
              }
              onClose={close}
            />
          )}
          {typeof open === 'object' && open && (
            <EntityDialog
              title="Lift restriction"
              submitLabel="Confirm lift"
              schema={liftRestrictionSchema}
              fields={[{ name: 'note', label: 'Clinical reason', type: 'textarea' }]}
              defaults={{ note: '' }}
              onSubmit={(body) =>
                save(
                  'POST',
                  `/activities/restrictions/${open.lift}/lift`,
                  body,
                  'Restriction lifted.',
                )
              }
              onClose={close}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}

function Preferences() {
  const options = useActivityOptions();
  const [chosen, setChosen] = useState('');
  return (
    <Loaded query={options}>
      {({ residents }) => (
        <div className="grid gap-4">
          <SelectField
            label="Resident"
            className="sm:max-w-sm"
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">Choose a resident</option>
            {residents.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </SelectField>
          {chosen ? (
            <EngagementProfilePanel key={chosen} residentId={chosen} />
          ) : (
            <EmptyState title="Choose a resident to see their preferences" />
          )}
        </div>
      )}
    </Loaded>
  );
}

export function ActivitiesPage() {
  return (
    <div className="grid gap-4">
      <PageTitle title="Activities" description="Events, who takes part and what people enjoy." />
      <Tabs
        label="Activities"
        tabs={[
          { key: 'programme', label: 'Programme', content: <ActivitiesList /> },
          { key: 'preferences', label: 'Resident preferences', content: <Preferences /> },
        ]}
      />
    </div>
  );
}
