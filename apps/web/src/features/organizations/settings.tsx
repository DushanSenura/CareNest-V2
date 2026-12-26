'use client';

import type { OrganizationSettingsView } from '@carenest/types';
import { Alert, Button, CheckboxField, TextField } from '@carenest/ui';
import { organizationSettingsSchema } from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Loaded, Panel } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';

const megabytes = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

function SettingsForm({ settings }: { settings: OrganizationSettingsView }) {
  const queryClient = useQueryClient();
  // The name and logo are part of who is signed in.
  const refresh = () =>
    Promise.all(
      [['organization-settings'], ['auth', 'me']].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  const [form, setForm] = useState({
    displayName: settings.displayName ?? '',
    defaultTimezone: settings.defaultTimezone ?? '',
    offlineCare: settings.offlineCare,
    carePlanSecondReview: settings.carePlanSecondReview,
  });
  const save = useMutation({
    mutationFn: async () => {
      const body = { ...form, version: settings.version };
      const parsed = organizationSettingsSchema.safeParse(body);
      if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
      return send('PUT', '/organization-settings', body);
    },
    onSuccess: () => {
      toast.success('Settings saved.');
      return refresh();
    },
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return send('POST', '/organization-settings/logo', body);
    },
    onSuccess: () => {
      toast.success('Logo saved.');
      return refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const text = (key: 'displayName' | 'defaultTimezone') => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [key]: event.target.value }),
  });
  const { usedBytes, limitBytes } = settings.storage;
  return (
    <div className="grid max-w-xl grid-cols-1 gap-4 text-sm">
      <p>
        Files stored: {megabytes(usedBytes)}
        {limitBytes === null ? ' · no storage limit' : ` of ${megabytes(limitBytes)}`}
      </p>
      <div className="grid grid-cols-1 gap-2">
        {settings.hasLogo && (
          // Served by the API under the signed-in session, so the image optimiser cannot fetch it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/v1/organization-settings/logo?v=${settings.version}`}
            alt={`${settings.displayName ?? settings.organization} logo`}
            className="h-16 w-auto justify-self-start"
          />
        )}
        <label className="grid min-w-0 grid-cols-1 gap-1 font-medium">
          Logo (PNG or JPEG)
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = '';
            }}
            className="min-h-11 w-full min-w-0 text-sm font-normal"
          />
        </label>
      </div>
      <form
        method="post"
        aria-label="Organization settings"
        className="grid grid-cols-1 gap-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <TextField label="Name shown to staff" maxLength={120} {...text('displayName')} />
        <TextField label="Usual time zone for new facilities" {...text('defaultTimezone')} />
        <CheckboxField
          label="Allow offline care drafts on staff devices"
          checked={form.offlineCare}
          onChange={(event) => setForm({ ...form, offlineCare: event.target.checked })}
        />
        <p className="text-muted-foreground">
          Staff can then tick checklist items and write short care notes without a connection. They
          are kept encrypted on the device for at most 24 hours and removed at sign-out.
        </p>
        <CheckboxField
          label="Care plans need a second person to approve them"
          checked={form.carePlanSecondReview}
          onChange={(event) => setForm({ ...form, carePlanSecondReview: event.target.checked })}
        />
        <Button type="submit" className="justify-self-start" loading={save.isPending}>
          Save settings
        </Button>
      </form>
    </div>
  );
}

export function OrganizationSettingsPanel() {
  const settings = useQuery({
    queryKey: ['organization-settings'],
    queryFn: ({ signal }) => getData<OrganizationSettingsView>('/organization-settings', signal),
  });
  return (
    <Panel title="Settings">
      <Loaded query={settings}>
        {(data) => <SettingsForm key={data.version} settings={data} />}
      </Loaded>
    </Panel>
  );
}
