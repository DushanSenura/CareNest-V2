'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { OrdersPage } from '@/features/inventory/procurement';

export default function Page() {
  return (
    <RequireAccess
      anyOf={['procurement.manage', 'procurement.approve', 'inventory.manage', 'expenses.manage']}
    >
      <OrdersPage />
    </RequireAccess>
  );
}
