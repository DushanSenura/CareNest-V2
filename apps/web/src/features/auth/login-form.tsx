'use client';

import type { LoginResult } from '@carenest/types';
import { loginSchema } from '@carenest/validation';
import { Alert, Button, CheckboxField, PasswordField, TextField } from '@carenest/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Lock, Mail, WifiOff } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { type ReactNode, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { errorMessage, send } from '@/lib/api';
import { useSignedIn } from './session';
import { useOnline } from './use-online';

const OFFLINE =
  'You are offline. Connect to a network to sign in. Nothing has been sent to the server.';

function Appear({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

function OfflineNotice() {
  return (
    <Appear>
      <Alert>
        <span className="flex items-start gap-2">
          <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
          {OFFLINE}
        </span>
      </Alert>
    </Appear>
  );
}

const submitClasses =
  'h-13 w-full rounded-xl bg-brand-solid text-base font-semibold text-white hover:bg-brand-deep hover:shadow-lg hover:brightness-100 pointer-coarse:h-13 [&_svg]:size-5';

export function LoginForm() {
  const signedIn = useSignedIn();
  const online = useOnline();
  // A ref blocks a second submission that arrives before React re-renders the disabled button.
  const submitting = useRef(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });

  const handle = (result: LoginResult) => {
    if (result.status === 'authenticated') signedIn(result.user);
    else {
      form.resetField('password');
      setChallenge(result.challengeToken);
    }
  };
  const login = useMutation({
    // Run (and fail) immediately without a network rather than queueing the credentials.
    networkMode: 'always',
    mutationFn: (body: object) => send<LoginResult>('POST', '/auth/login', body),
    onSuccess: handle,
    onSettled: () => {
      submitting.current = false;
    },
  });

  if (challenge) {
    return (
      <MfaStep challengeToken={challenge} onDone={handle} onCancel={() => setChallenge(null)} />
    );
  }
  const { errors } = form.formState;
  const busy = login.isPending || (login.isSuccess && login.data.status === 'authenticated');

  return (
    <form
      // POST, so credentials can never end up in the address bar if scripts have not loaded.
      method="post"
      noValidate
      aria-busy={busy || undefined}
      className="grid gap-4 compact:gap-2.5"
      onSubmit={(event) =>
        void form.handleSubmit((values) => {
          if (!navigator.onLine || submitting.current) return;
          submitting.current = true;
          login.mutate(values);
        })(event)
      }
    >
      {!online && <OfflineNotice />}
      {login.error && online && (
        <Appear key={login.failureCount}>
          <Alert tone="danger">{errorMessage(login.error)}</Alert>
        </Appear>
      )}
      <TextField
        label="Email"
        labelIcon={<Mail aria-hidden className="size-5" />}
        controlSize="lg"
        className="animate-rise [animation-delay:140ms]"
        type="email"
        inputMode="email"
        placeholder="Enter your email address"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        readOnly={busy}
        error={errors.email?.message}
        {...form.register('email')}
      />
      <PasswordField
        label="Password"
        labelIcon={<Lock aria-hidden className="size-5" />}
        controlSize="lg"
        className="animate-rise [animation-delay:200ms]"
        placeholder="Enter your password"
        autoComplete="current-password"
        readOnly={busy}
        error={errors.password?.message}
        {...form.register('password')}
      />
      <div className="flex animate-rise flex-wrap items-center justify-between gap-x-3 [animation-delay:260ms]">
        <CheckboxField label="Remember me" {...form.register('rememberMe')} />
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4"
        >
          Forgot password?
        </Link>
      </div>
      <div className="animate-rise [animation-delay:320ms]">
        <Button type="submit" className={submitClasses} loading={busy} disabled={!online}>
          {busy ? (
            'Signing in…'
          ) : (
            <>
              Sign in
              <ArrowRight aria-hidden />
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

function MfaStep({
  challengeToken,
  onDone,
  onCancel,
}: {
  challengeToken: string;
  onDone: (result: LoginResult) => void;
  onCancel: () => void;
}) {
  const online = useOnline();
  const [code, setCode] = useState('');
  const verify = useMutation({
    networkMode: 'always',
    mutationFn: () =>
      send<LoginResult>('POST', '/auth/mfa/verify', { challengeToken, code: code.trim() }),
    onSuccess: onDone,
  });
  const ready = online && code.trim().length >= 6;
  return (
    <form
      method="post"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !verify.isPending) verify.mutate();
      }}
    >
      {!online && <OfflineNotice />}
      {verify.error && online && <Alert tone="danger">{errorMessage(verify.error)}</Alert>}
      <TextField
        label="Verification code"
        hint="Enter the code from your authenticator app, or a recovery code."
        controlSize="lg"
        autoComplete="one-time-code"
        autoFocus
        required
        minLength={6}
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      <Button type="submit" className={submitClasses} loading={verify.isPending} disabled={!ready}>
        Verify
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        Back to sign in
      </Button>
    </form>
  );
}
