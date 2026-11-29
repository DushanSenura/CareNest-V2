'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { SecurityEvents } from '@/features/reporting/security';

export default function Page() {
  return (
    <RequireAccess anyOf={['security.monitor', 'access_reviews.manage']}>
      <SecurityEvents />
    </RequireAccess>
  );
}
