'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PlansPage } from '@/features/finance/billing';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read']}>
      <PlansPage />
    </RequireAccess>
  );
}
