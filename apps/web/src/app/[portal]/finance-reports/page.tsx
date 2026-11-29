'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { FinanceReportPage } from '@/features/finance/reports';

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read']}>
      <FinanceReportPage />
    </RequireAccess>
  );
}
