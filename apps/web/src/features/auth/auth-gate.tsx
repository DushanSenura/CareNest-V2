'use client';

import { ApiError } from '@carenest/api-client';
import { ErrorState, Skeleton } from '@carenest/ui';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { errorMessage } from '@/lib/api';
import { useLeaveSession, useMe, UserContext } from './session';
import { SessionExpiryWarning } from './session-expiry-warning';

/**
 * Keeps signed-out visitors away from protected pages. This is navigation only: the API enforces
 * authentication and permissions for all data.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const leave = useLeaveSession();
  const router = useRouter();
  const pathname = usePathname();
  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const mustChange = !!me.data?.mustChangePassword && pathname !== '/change-password';

  useEffect(() => {
    if (signedOut) leave();
  }, [signedOut, leave]);
  useEffect(() => {
    if (mustChange) router.replace('/change-password');
  }, [mustChange, router]);

  if (me.error && !signedOut) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <ErrorState
          title="Cannot load your account"
          description={errorMessage(me.error)}
          onRetry={() => me.refetch()}
          retrying={me.isFetching}
        />
      </main>
    );
  }
  if (!me.data || signedOut || mustChange) {
    return (
      <main className="mx-auto grid max-w-3xl gap-4 p-6" aria-busy>
        <p className="sr-only">Loading</p>
        <Skeleton className="h-12" />
        <Skeleton className="h-64" />
      </main>
    );
  }
  return (
    <UserContext.Provider value={me.data}>
      {children}
      <SessionExpiryWarning />
    </UserContext.Provider>
  );
}
