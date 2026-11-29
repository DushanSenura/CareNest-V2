'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { LedgerPage } from '@/features/finance/books';

export default function Page() {
  return (
    <RequireAccess anyOf={['expenses.manage', 'billing.manage', 'payments.record']}>
      <LedgerPage />
    </RequireAccess>
  );
}
