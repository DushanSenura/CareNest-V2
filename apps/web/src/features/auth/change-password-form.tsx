'use client';

import { changePasswordSchema } from '@carenest/validation';
import { Alert, Button, PasswordField } from '@carenest/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { errorMessage, send } from '@/lib/api';
import { ME_KEY } from './session';

const schema = changePasswordSchema
  .extend({ confirm: z.string() })
  .refine((value) => value.newPassword === value.confirm, {
    path: ['confirm'],
    message: 'The passwords do not match',
  });

export function ChangePasswordForm({ onChanged }: { onChanged?: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const change = useMutation({
    mutationFn: (body: object) => send('POST', '/auth/change-password', body),
    onSuccess: async () => {
      form.reset();
      await queryClient.invalidateQueries({ queryKey: ['auth'] });
      await queryClient.refetchQueries({ queryKey: ME_KEY });
      onChanged?.();
    },
  });
  const { errors } = form.formState;

  return (
    <form
      method="post"
      noValidate
      className="grid max-w-md gap-4"
      onSubmit={form.handleSubmit(({ currentPassword, newPassword }) =>
        change.mutate({ currentPassword, newPassword }),
      )}
    >
      {change.error && <Alert tone="danger">{errorMessage(change.error)}</Alert>}
      {change.isSuccess && (
        <Alert tone="success">Password changed. Your other sessions were signed out.</Alert>
      )}
      <PasswordField
        label="Current password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...form.register('currentPassword')}
      />
      <PasswordField
        label="New password"
        hint="At least 12 characters."
        autoComplete="new-password"
        error={errors.newPassword?.message}
        {...form.register('newPassword')}
      />
      <PasswordField
        label="Repeat new password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register('confirm')}
      />
      <Button type="submit" loading={change.isPending} className="justify-self-start">
        Change password
      </Button>
    </form>
  );
}
