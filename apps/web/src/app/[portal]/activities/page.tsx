'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { ActivitiesPage } from '@/features/engagement/activities';

export default function Page() {
  return (
    <RequireAccess anyOf={['activities.read', 'activities.manage']}>
      <ActivitiesPage />
    </RequireAccess>
  );
}
