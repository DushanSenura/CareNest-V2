'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { ExceptionalAccess } from '@/features/daily-reports/access';

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.grant_access']}>
      <ExceptionalAccess />
    </RequireAccess>
  );
}
