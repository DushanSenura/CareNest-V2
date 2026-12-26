'use client';

import { Alert, Button, CheckboxField, TextField } from '@carenest/ui';
import { securityPolicySchema, type SecurityPolicyValues } from '@carenest/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, getData, send } from '@/lib/api';
import { Loaded, Panel } from './section';

type Policy = SecurityPolicyValues & { version: number; auditRecordsPastRetention: number };

const NUMBERS = [
  ['passwordMinLength', 'Shortest password', 12, 20],
  ['idleMinutes', 'Sign out after idle minutes', 5, 30],
  ['absoluteHours', 'Longest session in hours', 1, 12],
  ['rememberedDays', 'Longest “remember me” session in days', 1, 30],
  ['auditRetentionYears', 'Keep audit records online for years', 1, 30],
] as const;

function PolicyForm({ policy }: { policy: Policy }) {
  const queryClient = useQueryClient();
  const [mfa, setMfa] = useState(policy.mfaForPrivileged);
  const [values, setValues] = useState(() =>
    Object.fromEntries(NUMBERS.map(([key]) => [key, String(policy[key])])),
  );
  const save = useMutation({
    mutationFn: async () => {
      const parsed = securityPolicySchema.safeParse({
        mfaForPrivileged: mfa,
        ...Object.fromEntries(NUMBERS.map(([key]) => [key, Number(values[key])])),
        version: policy.version,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0]!;
        const label = NUMBERS.find(([key]) => key === issue.path[0])?.[1];
        throw new Error(`${label}: ${issue.message}`);
      }
      return send('PUT', '/platform/security-policy', parsed.data);
    },
    onSuccess: () => {
      toast.success('Sign-in policy saved.');
      return queryClient.invalidateQueries({ queryKey: ['platform'] });
    },
  });
  return (
    <form
      method="post"
      aria-label="Sign-in policy"
      className="grid max-w-xl gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">
        These can only tighten the built-in rules. Session limits apply to new activity.
      </p>
      {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      <CheckboxField
        label="Require two-step verification for privileged roles"
        checked={mfa}
        onChange={(event) => setMfa(event.target.checked)}
      />
      {NUMBERS.map(([key, label, min, max]) => (
        <TextField
          key={key}
          label={label}
          type="number"
          min={min}
          max={max}
          value={values[key]}
          onChange={(event) => setValues({ ...values, [key]: event.target.value })}
        />
      ))}
      <p className="text-sm text-muted-foreground">
        Audit records are never deleted. {policy.auditRecordsPastRetention.toLocaleString()} are
        older than the period above and due for archiving.
      </p>
      <Button type="submit" className="justify-self-start" loading={save.isPending}>
        Save policy
      </Button>
    </form>
  );
}

export function SecurityPolicyPanel() {
  const policy = useQuery({
    queryKey: ['platform', 'security-policy'],
    queryFn: ({ signal }) => getData<Policy>('/platform/security-policy', signal),
  });
  return (
    <Panel title="Sign-in policy">
      <Loaded query={policy}>{(data) => <PolicyForm key={data.version} policy={data} />}</Loaded>
    </Panel>
  );
}
