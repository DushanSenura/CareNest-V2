'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { InvoicesList } from '@/features/finance/billing';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read']}>
      <InvoicesList />
    </RequireAccess>
  );
}
