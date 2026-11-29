'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PaymentsPage } from '@/features/finance/payments';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read', 'payments.record']}>
      <PaymentsPage />
    </RequireAccess>
  );
}
