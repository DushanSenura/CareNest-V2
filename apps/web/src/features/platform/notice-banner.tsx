'use client';

import type { PlatformNotice } from '@carenest/types';
import { Alert } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { getData } from '@/lib/api';

/** Maintenance and announcement messages. Appears at once, without animation. */
export function NoticeBanner() {
  const notice = useQuery({
    queryKey: ['platform', 'notice'],
    queryFn: ({ signal }) => getData<PlatformNotice>('/platform/notice', signal),
    // Keeps an idle tab informed without extending the session too eagerly.
    refetchInterval: false,
  });
  const { maintenance, announcement } = notice.data ?? {};
  if (!maintenance && !announcement) return null;
  return (
    <div className="mb-4 grid gap-2">
      {maintenance && (
        <Alert tone="danger">
          <strong>Maintenance: changes are paused.</strong> {maintenance}
        </Alert>
      )}
      {announcement && <Alert>{announcement}</Alert>}
    </div>
  );
}
