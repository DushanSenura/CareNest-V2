'use client';

import type { MfaSetup } from '@carenest/types';
import { Alert, Button, PasswordField, TextField } from '@carenest/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useUser } from '@/features/auth/session';
import { errorMessage, send } from '@/lib/api';

const submit = (action: () => void) => (event: FormEvent) => {
  event.preventDefault();
  action();
};

export function MfaSection() {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['auth'] });
  const clear = () => {
    setPassword('');
    setCode('');
  };

  const begin = useMutation({
    mutationFn: () => send<MfaSetup>('POST', '/auth/mfa/setup', { password }),
    onSuccess: (result) => {
      clear();
      setSetup(result);
    },
  });
  const enable = useMutation({
    mutationFn: () => send<{ recoveryCodes: string[] }>('POST', '/auth/mfa/enable', { code }),
    onSuccess: (result) => {
      clear();
      setSetup(null);
      setRecoveryCodes(result.recoveryCodes);
      return refresh();
    },
  });
  const disable = useMutation({
    mutationFn: () => send('POST', '/auth/mfa/disable', { password, code }),
    onSuccess: () => {
      clear();
      setRecoveryCodes(null);
      return refresh();
    },
  });
  const error = begin.error ?? enable.error ?? disable.error;

  if (recoveryCodes) {
    return (
      <div className="grid max-w-md gap-3">
        <Alert tone="success">
          Multi-factor authentication is on. Save these recovery codes now; they are not shown
          again. Each works once.
        </Alert>
        <ul
          aria-label="Recovery codes"
          className="grid grid-cols-2 gap-2 rounded-lg border p-3 font-mono text-sm"
        >
          {recoveryCodes.map((value) => (
            <li key={value}>{value}</li>
          ))}
        </ul>
        <Button className="justify-self-start" onClick={() => setRecoveryCodes(null)}>
          I have saved them
        </Button>
      </div>
    );
  }

  return (
    <div className="grid max-w-md gap-4">
      {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
      {user.mfaEnabled ? (
        <form method="post" className="grid gap-3" onSubmit={submit(() => disable.mutate())}>
          <p className="text-sm">Multi-factor authentication is on.</p>
          <PasswordField
            label="Password to turn it off"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <TextField
            label="Authenticator code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <Button
            type="submit"
            variant="danger"
            className="justify-self-start"
            loading={disable.isPending}
          >
            Turn off
          </Button>
        </form>
      ) : setup ? (
        <form method="post" className="grid gap-3" onSubmit={submit(() => enable.mutate())}>
          <p className="text-sm">
            Scan this with an authenticator app, then enter the code it shows.
          </p>
          {/* A generated data URL: next/image adds nothing here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={setup.qrCode}
            alt="QR code for your authenticator app"
            width={180}
            height={180}
            className="rounded-md bg-white p-1"
          />
          <p className="text-sm break-all text-muted-foreground">
            Or type this key: <code data-testid="mfa-secret">{setup.secret}</code>
          </p>
          <TextField
            label="Authenticator code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" loading={enable.isPending}>
              Turn on
            </Button>
            <Button variant="ghost" onClick={() => setSetup(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <form method="post" className="grid gap-3" onSubmit={submit(() => begin.mutate())}>
          <p className="text-sm">Add a second step to sign-in using an authenticator app.</p>
          <PasswordField
            label="Password to set it up"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" className="justify-self-start" loading={begin.isPending}>
            Set up
          </Button>
        </form>
      )}
    </div>
  );
}
