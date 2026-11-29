'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PaymentSettingsPage } from '@/features/finance/books';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.manage', 'payments.record']}>
      <PaymentSettingsPage />
    </RequireAccess>
  );
}
