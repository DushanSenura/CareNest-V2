'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { landingPath, useMe } from './session';

/**
 * Sends someone who already has a session past the sign-in page. The form stays visible while
 * the session is checked, so a signed-out visitor never waits for it.
 */
export function RedirectSignedIn() {
  const { data, error } = useMe();
  const router = useRouter();
  // A failed check can leave earlier data behind, which no longer proves there is a session.
  const target = data && !error ? landingPath(data) : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  return null;
}
