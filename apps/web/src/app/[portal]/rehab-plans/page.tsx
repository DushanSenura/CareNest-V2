'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { RehabPlansList } from '@/features/rehab/plans';

export default function Page() {
  return (
    <RequireAccess anyOf={['rehabilitation.read']}>
      <RehabPlansList />
    </RequireAccess>
  );
}
