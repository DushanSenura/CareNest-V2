'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { DailyReportOverview } from '@/features/daily-reports/overview';

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.monitor']}>
      <DailyReportOverview />
    </RequireAccess>
  );
}
