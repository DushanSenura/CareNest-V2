'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { RefundsPage } from '@/features/finance/payments';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read', 'payments.refund']}>
      <RefundsPage />
    </RequireAccess>
  );
}
