'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { MaintenanceRequestsPage } from '@/features/maintenance/maintenance';

export default function Page() {
  return (
    <RequireAccess anyOf={['maintenance.request', 'maintenance.read', 'maintenance.manage']}>
      <MaintenanceRequestsPage />
    </RequireAccess>
  );
}
