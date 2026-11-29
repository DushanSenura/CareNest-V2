'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PayablesPage } from '@/features/finance/books';

export default function Page() {
  return (
    <RequireAccess anyOf={['expenses.manage', 'billing.manage', 'procurement.approve']}>
      <PayablesPage />
    </RequireAccess>
  );
}
