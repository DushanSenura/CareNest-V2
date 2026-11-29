'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { SuppliersPage } from '@/features/inventory/procurement';

export default function Page() {
  return (
    <RequireAccess
      anyOf={['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage']}
    >
      <SuppliersPage />
    </RequireAccess>
  );
}
