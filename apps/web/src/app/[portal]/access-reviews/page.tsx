'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AccessReviews } from '@/features/reporting/security';

export default function Page() {
  return (
    <RequireAccess anyOf={['access_reviews.manage']}>
      <AccessReviews />
    </RequireAccess>
  );
}
