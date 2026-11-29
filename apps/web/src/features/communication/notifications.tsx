'use client';

import type {
  NotificationCounts,
  NotificationEntry,
  NotificationPreferences,
} from '@carenest/types';
import { Alert, Badge, Button, CheckboxField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ActionButton } from '@/components/forms/actions';
import { useRecords } from '@/components/forms/record-list';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { PushDevice } from '@/features/pwa/push';
import { FilterSelect } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const REFRESH_MS = 30_000;

/** The bell in the top bar, with the number of unread notifications. */
export function NotificationBell() {
  const { href } = useUser();
  const counts = useQuery({
    queryKey: ['notifications/counts'],
    refetchInterval: REFRESH_MS,
    queryFn: ({ signal }) => getData<NotificationCounts>('/notifications/counts', signal),
  });
  const unread = counts.data?.unread ?? 0;
  return (
    <Link
      href={href('notifications')}
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      className="relative flex size-11 items-center justify-center rounded-md hover:bg-primary/10"
    >
      <Bell aria-hidden className="size-5" />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute top-1 right-1 min-w-4 rounded-full bg-danger px-1 text-center text-[0.625rem] leading-4 font-semibold text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function History() {
  const { href } = useUser();
  const save = useSave();
  const [unread, setUnread] = useState('');
  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <ActionButton
          label="Mark all as read"
          path="/notifications/read"
          message="All notifications marked as read."
        />
      </div>
      <ResourceList<NotificationEntry>
        title="History"
        headingLevel="h2"
        path="notifications"
        searchLabel="Notification history"
        filters={{ unread }}
        filterControls={
          <FilterSelect
            label="Show"
            all="All notifications"
            value={unread}
            onChange={setUnread}
            options={[{ value: 'true', label: 'Unread only' }]}
          />
        }
        renderItem={(row) => {
          const [segment = '', id] = row.path.split('/');
          return (
            <>
              <div className="min-w-0 text-sm">
                <Link
                  href={id ? `${href(segment)}/${id}` : href(segment)}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  onClick={() => {
                    if (!row.readAt) {
                      void save('POST', '/notifications/read', { id: row.id }, 'Marked as read.');
                    }
                  }}
                >
                  {row.title}
                </Link>
                <p className="text-muted-foreground">
                  {humanise(row.category)} · {formatDateTime(row.createdAt)}
                  {row.email ? ` · email ${row.email.toLowerCase()}` : ''}
                  {row.push ? ` · push ${row.push.toLowerCase()}` : ''}
                </p>
              </div>
              {!row.readAt && <Badge tone="warning">Unread</Badge>}
            </>
          );
        }}
      />
    </div>
  );
}

function PreferenceForm({ initial }: { initial: NotificationPreferences }) {
  const save = useSave();
  const [chosen, setChosen] = useState(initial.preferences);
  const toggle = (category: string, channel: 'email' | 'push', value: boolean) =>
    setChosen((old) =>
      old.map((row) => (row.category === category ? { ...row, [channel]: value } : row)),
    );
  const submit = useMutation({
    mutationFn: () =>
      save('PUT', '/notifications/preferences', { preferences: chosen }, 'Preferences saved.'),
  });
  return (
    <form
      method="post"
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate();
      }}
    >
      {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        {(['email', 'push'] as const).map((channel) => (
          <fieldset key={channel} className="grid content-start gap-1">
            <legend className="text-sm font-medium">
              {channel === 'email' ? 'Also send me an email for' : 'Also push to my browser for'}
            </legend>
            {chosen.map((preference) => (
              <CheckboxField
                key={preference.category}
                label={`${humanise(preference.category)} (${channel})`}
                checked={preference[channel]}
                onChange={(event) => toggle(preference.category, channel, event.target.checked)}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <div>
        <Button type="submit" loading={submit.isPending}>
          Save preferences
        </Button>
      </div>
    </form>
  );
}

function Preferences() {
  const preferences = useRecords<NotificationPreferences>('notifications/preferences');
  return (
    <Panel title="Email and push notifications">
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          Notifications always appear here. Emails and push messages only say that something is
          waiting; they contain no resident details.
        </p>
        <PushDevice />
        <Loaded query={preferences}>{(data) => <PreferenceForm initial={data} />}</Loaded>
      </div>
    </Panel>
  );
}

export function Notifications() {
  return (
    <div className="grid gap-4">
      <PageTitle title="Notifications" />
      <Tabs
        label="Notifications"
        tabs={[
          { key: 'history', label: 'History', content: <History /> },
          { key: 'preferences', label: 'Preferences', content: <Preferences /> },
        ]}
      />
    </div>
  );
}
