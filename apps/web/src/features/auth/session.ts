'use client';

import type { Permission } from '@carenest/permissions';
import type { CurrentUser } from '@carenest/types';
import type { SwitchContextInput } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext } from 'react';
import { portalPath } from '@/features/navigation/config';
import { wipeDrafts } from '@/features/offline/drafts';
import { api, getData, send } from '@/lib/api';

export const ME_KEY = ['auth', 'me'] as const;
const CHANNEL = 'carenest.session';
export type SessionMessage = 'signed-out' | 'context-changed';

export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => getData<CurrentUser>('/auth/me', signal),
    retry: false,
  });
}

/** Provided by the protected layout once the user is known. */
export const UserContext = createContext<CurrentUser | null>(null);

export function useUser() {
  const user = useContext(UserContext);
  if (!user) throw new Error('useUser must be used inside the protected layout');
  return {
    user,
    can: (permission: Permission) => user.permissions.includes(permission),
    /** A link inside the current role's portal. */
    href: (segment = '') => portalPath(user.assignment.role, segment),
  };
}

function announce(message: SessionMessage): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(message);
  channel.close();
}

export function onSessionMessage(handler: (message: SessionMessage) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<SessionMessage>) => handler(event.data);
  return () => channel.close();
}

/** Discards everything held in memory for the previous user. */
export function useLeaveSession() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(
    (reason?: 'expired') => {
      api.sessionExpiry.clear();
      queryClient.clear();
      router.replace(reason ? `/login?reason=${reason}` : '/login');
    },
    [queryClient, router],
  );
}

export function useSignOut() {
  const leave = useLeaveSession();
  return async (everywhere = false) => {
    // Failure is reported to the caller: the user must not believe they are signed out.
    await send('POST', everywhere ? '/auth/logout-all' : '/auth/logout');
    // Signing out removes what was waiting on this device.
    await wipeDrafts().catch(() => undefined);
    announce('signed-out');
    leave();
  };
}

/** Where a signed-in user starts: their dashboard, unless a password change comes first. */
export function landingPath(user: CurrentUser): string {
  return user.mustChangePassword ? '/change-password' : portalPath(user.assignment.role);
}

export function useSignedIn() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return (user: CurrentUser) => {
    queryClient.clear();
    queryClient.setQueryData(ME_KEY, user);
    router.replace(landingPath(user));
  };
}

/** Drops cached records, which belong to the previous role or location, and reloads the user. */
export function useAdoptContext() {
  const queryClient = useQueryClient();
  return useCallback(
    (user: CurrentUser) => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[1] !== ME_KEY[1] });
      queryClient.setQueryData(ME_KEY, user);
    },
    [queryClient],
  );
}

export function useSwitchContext() {
  const adopt = useAdoptContext();
  const router = useRouter();
  return async (choice: SwitchContextInput) => {
    const user = await send<CurrentUser>('POST', '/auth/context', choice);
    adopt(user);
    announce('context-changed');
    router.push(portalPath(user.assignment.role));
  };
}
