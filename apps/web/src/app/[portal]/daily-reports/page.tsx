'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { DailyReportBoard } from '@/features/daily-reports/board';

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.read']}>
      <DailyReportBoard />
    </RequireAccess>
  );
}
