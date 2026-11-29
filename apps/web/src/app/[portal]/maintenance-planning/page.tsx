'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PlanningPage } from '@/features/maintenance/maintenance';

export default function Page() {
  return (
    <RequireAccess anyOf={['maintenance.read', 'maintenance.manage']}>
      <PlanningPage />
    </RequireAccess>
  );
}
