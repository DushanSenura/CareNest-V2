'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { ReportList } from '@/features/daily-reports/report-list';

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.read']}>
      <ReportList kind="SAVED" />
    </RequireAccess>
  );
}
