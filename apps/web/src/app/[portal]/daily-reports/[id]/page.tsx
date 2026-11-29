'use client';

import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { DailyReportWorkspace } from '@/features/daily-reports/workspace';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAccess anyOf={['daily_reports.read']}>
      <DailyReportWorkspace id={id} />
    </RequireAccess>
  );
}
