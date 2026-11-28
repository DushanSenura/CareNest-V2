'use client';

import type { CurrentUser } from '@carenest/types';
import { Button, Dialog, DialogContent } from '@carenest/ui';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, getData } from '@/lib/api';
import { onSessionMessage, useAdoptContext, useLeaveSession } from './session';

const WARN_BEFORE_MS = 2 * 60_000;

/** Warns before an idle session ends, and leaves the page once it has. */
export function SessionExpiryWarning() {
  const expiresAt = useSyncExternalStore(
    api.sessionExpiry.subscribe,
    api.sessionExpiry.get,
    () => null,
  );
  const leave = useLeaveSession();
  const adopt = useAdoptContext();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  // Keeps this tab in step with sign-out or a role switch made in another one.
  useEffect(
    () =>
      onSessionMessage((message) => {
        if (message === 'signed-out') leave();
        else
          getData<CurrentUser>('/auth/me')
            .then(adopt)
            .catch(() => leave('expired'));
      }),
    [leave, adopt],
  );

  const expired = expiresAt !== null && now >= expiresAt;
  useEffect(() => {
    if (!expired) return;
    // The server decides: activity in another tab may have extended the session.
    getData('/auth/me').catch(() => leave('expired'));
  }, [expired, leave]);

  const warning = expiresAt !== null && !expired && expiresAt - now <= WARN_BEFORE_MS;
  const stay = () => {
    getData('/auth/me')
      .then(() => setNow(Date.now()))
      .catch(() => leave('expired'));
  };

  return (
    <Dialog open={warning} onOpenChange={(open) => !open && stay()}>
      <DialogContent
        title="Your session is about to end"
        description="You have been inactive. Unsaved work will be lost if the session ends."
      >
        <Button onClick={stay}>Stay signed in</Button>
      </DialogContent>
    </Dialog>
  );
}
