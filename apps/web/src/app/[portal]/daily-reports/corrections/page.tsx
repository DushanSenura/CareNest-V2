'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { CorrectionRequests } from '@/features/daily-reports/corrections';

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.request_amendment', 'daily_reports.amend_finalized']}>
      <CorrectionRequests />
    </RequireAccess>
  );
}
