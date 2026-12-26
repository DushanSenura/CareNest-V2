'use client';

import type { BackupPolicyView } from '@carenest/types';
import { Alert, Button, TextField } from '@carenest/ui';
import { backupPolicySchema, BACKUPS_ALWAYS_KEPT } from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Loaded, Panel } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';

function PolicyForm({ policy }: { policy: BackupPolicyView }) {
  const queryClient = useQueryClient();
  const [everyHours, setEvery] = useState(String(policy.everyHours));
  const [keepDays, setKeep] = useState(String(policy.keepDays));
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        everyHours: Number(everyHours),
        keepDays: Number(keepDays),
        version: policy.version,
      };
      const parsed = backupPolicySchema.safeParse(body);
      if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
      return send('PUT', '/platform/backup-policy', body);
    },
    onSuccess: () => {
      toast.success('Backup schedule saved.');
      return queryClient.invalidateQueries({ queryKey: ['platform', 'backup-policy'] });
    },
  });
  return (
    <form
      method="post"
      aria-label="Backup schedule"
      className="grid max-w-xl gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      <TextField
        label="Hours between backups"
        type="number"
        value={everyHours}
        onChange={(event) => setEvery(event.target.value)}
      />
      <TextField
        label="Days to keep database backups (0 keeps all)"
        type="number"
        value={keepDays}
        onChange={(event) => setKeep(event.target.value)}
      />
      <p className="text-sm text-muted-foreground">
        The backup service follows this schedule. When a number of days is set, older database
        backups are removed, never leaving fewer than {BACKUPS_ALWAYS_KEPT} verified ones. Restoring
        is done by an operator on the server.
      </p>
      <Button type="submit" className="justify-self-start" loading={save.isPending}>
        Save schedule
      </Button>
    </form>
  );
}

export function BackupPolicyPanel() {
  const policy = useQuery({
    queryKey: ['platform', 'backup-policy'],
    queryFn: ({ signal }) => getData<BackupPolicyView>('/platform/backup-policy', signal),
  });
  return (
    <Panel title="Schedule and retention">
      <Loaded query={policy}>{(data) => <PolicyForm key={data.version} policy={data} />}</Loaded>
    </Panel>
  );
}
