'use client';

import { use } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { AccessReview } from '@/features/reporting/security';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAccess anyOf={['access_reviews.manage']}>
      <AccessReview id={id} />
    </RequireAccess>
  );
}
