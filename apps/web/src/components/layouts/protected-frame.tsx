'use client';

import type { ReactNode } from 'react';
import { AppShell } from '@/components/layouts/app-shell';
import { AuthGate } from '@/features/auth/auth-gate';
import { useUser } from '@/features/auth/session';

/** A temporary password must be replaced before the application is shown at all. */
function Frame({ children }: { children: ReactNode }) {
  const { user } = useUser();
  return user.mustChangePassword ? (
    <main className="mx-auto max-w-xl px-4 py-8">{children}</main>
  ) : (
    <AppShell>{children}</AppShell>
  );
}

export function ProtectedFrame({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <Frame>{children}</Frame>
    </AuthGate>
  );
}
