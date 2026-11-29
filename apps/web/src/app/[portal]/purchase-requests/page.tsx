'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { RequestsPage } from '@/features/inventory/procurement';

export default function Page() {
  return (
    <RequireAccess anyOf={['procurement.request', 'procurement.approve', 'procurement.manage']}>
      <RequestsPage />
    </RequireAccess>
  );
}
