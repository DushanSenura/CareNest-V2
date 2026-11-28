'use client';

import { forgotPasswordSchema, newPasswordSchema } from '@carenest/validation';
import { Alert, Button, PasswordField, Skeleton, TextField } from '@carenest/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, errorMessage, send } from '@/lib/api';
import { useFragmentToken } from './use-fragment-token';

export const backToSignIn = (
  <Link href="/login" className="text-center text-sm font-medium text-primary underline">
    Back to sign in
  </Link>
);

export function ForgotPasswordForm() {
  const form = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const request = useMutation({
    mutationFn: (body: object) => send('POST', '/auth/forgot-password', body),
  });

  if (request.isSuccess) {
    return (
      <div className="grid gap-4">
        <Alert tone="success">
          If an account uses that address, a reset link is on its way. It expires in 30 minutes.
        </Alert>
        {backToSignIn}
      </div>
    );
  }
  return (
    <form
      method="post"
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((values) => request.mutate(values))}
    >
      {request.error && <Alert tone="danger">{errorMessage(request.error)}</Alert>}
      <TextField
        label="Email"
        type="email"
        autoComplete="username"
        error={form.formState.errors.email?.message}
        {...form.register('email')}
      />
      <Button type="submit" loading={request.isPending}>
        Send reset link
      </Button>
      {backToSignIn}
    </form>
  );
}

const confirmedPassword = z
  .object({ password: newPasswordSchema, confirm: z.string() })
  .refine((value) => value.password === value.confirm, {
    path: ['confirm'],
    message: 'The passwords do not match',
  });

export function ResetPasswordForm() {
  const token = useFragmentToken();
  const form = useForm({
    resolver: zodResolver(confirmedPassword),
    defaultValues: { password: '', confirm: '' },
  });
  const reset = useMutation({
    mutationFn: async (password: string) => {
      await send('POST', '/auth/reset-password', { token, password });
      api.sessionExpiry.clear();
    },
  });

  if (token === undefined) return <Skeleton className="h-40" />;
  if (reset.isSuccess) {
    return (
      <div className="grid gap-4">
        <Alert tone="success">Your password was changed. Sign in with the new password.</Alert>
        {backToSignIn}
      </div>
    );
  }
  if (!token) {
    return (
      <div className="grid gap-4">
        <Alert tone="danger">This page needs the link from your reset email.</Alert>
        <Link href="/forgot-password" className="text-center text-sm text-primary underline">
          Request a new link
        </Link>
      </div>
    );
  }
  const { errors } = form.formState;
  return (
    <form
      method="post"
      noValidate
      className="grid gap-4"
      onSubmit={form.handleSubmit((values) => reset.mutate(values.password))}
    >
      {reset.error && <Alert tone="danger">{errorMessage(reset.error)}</Alert>}
      <PasswordField
        label="New password"
        hint="At least 12 characters. A short sentence works well."
        autoComplete="new-password"
        error={errors.password?.message}
        {...form.register('password')}
      />
      <PasswordField
        label="Repeat new password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register('confirm')}
      />
      <Button type="submit" loading={reset.isPending}>
        Set new password
      </Button>
      {backToSignIn}
    </form>
  );
}

export function VerifyEmail() {
  const token = useFragmentToken();
  const verify = useMutation({
    mutationFn: () => send('POST', '/auth/verify-email', { token }),
  });

  if (token === undefined) return <Skeleton className="h-24" />;
  return (
    <div className="grid gap-4">
      {verify.isSuccess ? (
        <Alert tone="success">Your email address is confirmed.</Alert>
      ) : !token ? (
        <Alert tone="danger">This page needs the link from your verification email.</Alert>
      ) : (
        <>
          {verify.error && <Alert tone="danger">{errorMessage(verify.error)}</Alert>}
          {/* A click is required so that mail scanners cannot use up the link. */}
          <Button onClick={() => verify.mutate()} loading={verify.isPending}>
            Confirm email address
          </Button>
        </>
      )}
      {backToSignIn}
    </div>
  );
}
