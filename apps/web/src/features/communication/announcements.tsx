'use client';

import type { AnnouncementEntry, AnnouncementOptions } from '@carenest/types';
import { Badge } from '@carenest/ui';
import { announcementSchema } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle } from '@/features/platform/section';
import { useOwnFacility } from '@/features/schedule/shared';
import { formatDateTime } from '@/lib/format';

/** A `datetime-local` value, in the reader's own time, as an instant. */
const instant = (value: unknown) => (value ? new Date(String(value)).toISOString() : null);

function NewAnnouncement({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useRecords<AnnouncementOptions>('announcements/options');
  const own = useOwnFacility();
  if (!options.data) return null;
  const { wide, facilities, branches, departments, roles } = options.data;
  const toBody = (v: Record<string, unknown>) => ({
    ...v,
    publishAt: instant(v.publishAt),
    expiresAt: instant(v.expiresAt),
  });
  return (
    <EntityDialog
      title="New announcement"
      description="Do not include information about individual residents."
      submitLabel="Publish"
      schema={formSchema(
        {
          title: z.string(),
          body: z.string(),
          facilityId: z.string().nullable(),
          branchId: z.string().nullable(),
          departmentId: z.string().nullable(),
          roles: z.array(z.string()),
          publishAt: z.string(),
          expiresAt: z.string(),
          requiresAck: z.boolean(),
        },
        announcementSchema,
        toBody,
      )}
      fields={[
        { name: 'title', label: 'Title' },
        { name: 'body', label: 'Announcement', type: 'textarea' },
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: wide ? 'Everyone in my reach' : 'Choose your facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
          hidden: () => facilities.length === 0,
          resets: ['branchId', 'departmentId'],
        },
        {
          name: 'branchId',
          label: 'Branch',
          type: 'select',
          placeholder: 'All branches',
          options: (v) =>
            branches
              .filter((b) => b.facilityId === v.facilityId)
              .map((b) => ({ value: b.id, label: b.name })),
          hidden: (v) => !v.facilityId,
        },
        {
          name: 'departmentId',
          label: 'Department',
          type: 'select',
          placeholder: 'All departments',
          options: (v) =>
            departments
              .filter((d) => d.facilityId === v.facilityId)
              .map((d) => ({ value: d.id, label: d.name })),
          hidden: (v) => !v.facilityId,
        },
        {
          name: 'roles',
          label: 'Only these roles (none chosen means all staff)',
          type: 'checks',
          hint: 'Family accounts see it only if Guest is chosen.',
          options: roles.map((r) => ({ value: r.key, label: r.label })),
        },
        {
          name: 'publishAt',
          label: 'Publish at (empty publishes now)',
          type: 'datetime-local',
        },
        { name: 'expiresAt', label: 'Expires at (optional)', type: 'datetime-local' },
        {
          name: 'requiresAck',
          label: 'Ask readers to acknowledge',
          type: 'boolean',
          options: [
            { value: 'false', label: 'No' },
            { value: 'true', label: 'Yes' },
          ],
        },
      ]}
      defaults={{
        title: '',
        body: '',
        facilityId: own,
        branchId: null,
        departmentId: null,
        roles: [],
        publishAt: '',
        expiresAt: '',
        requiresAck: false,
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/announcements',
          toBody(values as Record<string, unknown>),
          'Announcement saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function List({ managed }: { managed: boolean }) {
  const { can } = useUser();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<AnnouncementEntry>
        title={managed ? 'Sent announcements' : 'For you'}
        headingLevel="h2"
        path="announcements"
        searchLabel="Search by title"
        filters={{ view: managed ? 'managed' : 'current' }}
        create={
          managed ? { label: 'New announcement', onClick: () => setCreating(true) } : undefined
        }
        renderItem={(row) => (
          <article className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-medium">{row.title}</h3>
                <p className="text-muted-foreground">
                  {row.by} · {formatDateTime(row.publishAt)} · {row.audience}
                  {row.expiresAt ? ` · until ${formatDateTime(row.expiresAt)}` : ''}
                </p>
              </div>
              {managed ? (
                <State value={row.state} />
              ) : row.acknowledged ? (
                <Badge tone="success">Acknowledged</Badge>
              ) : row.read ? (
                <Badge tone="neutral">Read</Badge>
              ) : (
                <Badge tone="warning">New</Badge>
              )}
            </div>
            <p className="whitespace-pre-line">{row.body}</p>
            <div className="flex flex-wrap items-center gap-2">
              {managed && row.reach && (
                <p className="text-muted-foreground">
                  Read by {row.reach.read}
                  {row.requiresAck ? `, acknowledged by ${row.reach.acknowledged}` : ''}
                </p>
              )}
              {!managed && can('announcements.read') && (
                <>
                  {row.requiresAck && !row.acknowledged ? (
                    <ActionButton
                      label="Acknowledge"
                      name={row.title}
                      path={`/announcements/${row.id}/acknowledgement`}
                      message="Acknowledged."
                    />
                  ) : (
                    !row.read && (
                      <ActionButton
                        label="Mark as read"
                        name={row.title}
                        path={`/announcements/${row.id}/read`}
                        message="Marked as read."
                      />
                    )
                  )}
                </>
              )}
              {row.mayWithdraw && (
                <ActionButton
                  label="Withdraw"
                  name={row.title}
                  path={`/announcements/${row.id}/withdrawal`}
                  body={{ version: row.version }}
                  message="Announcement withdrawn."
                />
              )}
            </div>
          </article>
        )}
      />
      {creating && <NewAnnouncement onClose={() => setCreating(false)} />}
    </>
  );
}

export function Announcements() {
  const { can } = useUser();
  return (
    <div className="grid gap-4">
      <PageTitle title="Announcements" />
      <Tabs
        label="Announcements"
        tabs={[
          { key: 'current', label: 'For you', content: <List managed={false} /> },
          ...(can('announcements.manage')
            ? [{ key: 'managed', label: 'Sent', content: <List managed /> }]
            : []),
        ]}
      />
    </div>
  );
}
