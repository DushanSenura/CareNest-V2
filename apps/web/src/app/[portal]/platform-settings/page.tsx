'use client';

import type { PlatformSetting } from '@carenest/types';
import { Alert, Button, CheckboxField, TextField } from '@carenest/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { RequireAccess } from '@/features/auth/require-access';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { SecurityPolicyPanel } from '@/features/platform/security-policy';
import { errorMessage, getData, send } from '@/lib/api';

const COPY: Record<string, { title: string; help: string; toggle: string }> = {
  maintenance: {
    title: 'Maintenance mode',
    help: 'People can still sign in and read, but cannot save changes. Platform administrators are not affected.',
    toggle: 'Pause changes across the platform',
  },
  announcement: {
    title: 'System announcement',
    help: 'Shown at the top of every page to everyone who is signed in.',
    toggle: 'Show the announcement',
  },
};

function SettingForm({ setting }: { setting: PlatformSetting }) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(setting.enabled);
  const [message, setMessage] = useState(setting.message);
  const copy = COPY[setting.key]!;
  const save = useMutation({
    mutationFn: () =>
      send('PUT', `/platform/settings/${setting.key}`, {
        enabled,
        message,
        version: setting.version,
      }),
    onSuccess: () => {
      toast.success(`${copy.title} saved.`);
      return queryClient.invalidateQueries({ queryKey: ['platform'] });
    },
  });
  return (
    <Panel title={copy.title}>
      <form
        method="post"
        aria-label={copy.title}
        className="grid max-w-xl gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <p className="text-sm text-muted-foreground">{copy.help}</p>
        {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <CheckboxField
          label={copy.toggle}
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <TextField
          label="Message"
          maxLength={300}
          required={enabled}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <Button type="submit" className="justify-self-start" loading={save.isPending}>
          Save
        </Button>
      </form>
    </Panel>
  );
}

function Settings() {
  const settings = useQuery({
    queryKey: ['platform', 'settings'],
    queryFn: ({ signal }) => getData<PlatformSetting[]>('/platform/settings', signal),
  });
  return (
    <div className="grid gap-5">
      <PageTitle title="Platform settings" />
      <SecurityPolicyPanel />
      <Loaded query={settings}>
        {(data) =>
          data.map((setting) => (
            // Remount after a save so the form holds the new version.
            <SettingForm key={`${setting.key}:${setting.version}`} setting={setting} />
          ))
        }
      </Loaded>
    </div>
  );
}

export default function PlatformSettingsPage() {
  return (
    <RequireAccess anyOf={['platform_settings.manage']}>
      <Settings />
    </RequireAccess>
  );
}
