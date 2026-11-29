'use client';

import { ApplicationSettings } from '@/features/pwa/pwa';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { placeOf } from '@/features/navigation/context-dialog';
import { MfaSection } from '@/features/settings/mfa-section';
import { HistorySection, SessionsSection } from '@/features/settings/sessions-section';
import { errorMessage, send } from '@/lib/api';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function AccountPage() {
  const { user } = useUser();
  const resend = useMutation({
    mutationFn: () => send('POST', '/auth/verify-email/resend'),
    onSuccess: () => toast.success('Verification email requested.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const details = [
    ['Name', `${user.firstName} ${user.lastName}`],
    ['Email', user.email],
    ['Organization', user.assignment.organization?.name ?? 'Platform'],
    [
      user.assignments.length > 1 ? 'Roles' : 'Role',
      user.assignments.map((item) => `${roleLabel(item.role)} (${placeOf(item)})`).join('; '),
    ],
  ].filter((row): row is [string, string] => !!row[1]);

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">My account</h1>
      {!user.emailVerified && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Your email address is not verified yet.</span>
            <Button
              variant="secondary"
              size="sm"
              loading={resend.isPending}
              onClick={() => resend.mutate()}
            >
              Resend verification
            </Button>
          </div>
        </Alert>
      )}
      <ApplicationSettings />
      <Section title="Profile">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mb-2 font-medium break-words sm:mb-0">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Password">
        <ChangePasswordForm />
      </Section>
      <Section title="Multi-factor authentication">
        <MfaSection />
      </Section>
      <Section title="Active sessions">
        <SessionsSection />
      </Section>
      <Section title="Sign-in history">
        <HistorySection />
      </Section>
    </div>
  );
}
