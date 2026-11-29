'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AccountsPage } from '@/features/finance/billing';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read']}>
      <AccountsPage />
    </RequireAccess>
  );
}
