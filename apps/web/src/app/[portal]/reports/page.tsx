'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { ReportCentre } from '@/features/reporting/reports';

export default function Page() {
  return (
    <RequireAccess anyOf={['reports.read']}>
      <ReportCentre />
    </RequireAccess>
  );
}
