'use client';

import { Skeleton } from '@carenest/ui';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { DailyReportBoard } from '@/features/daily-reports/board';

/** Caregivers fill reports in on the Daily care page, so links here lead there. */
function Reports() {
  const { user, href } = useUser();
  const router = useRouter();
  const caregiver = user.assignment.role === 'CAREGIVER';
  const target = href('daily-care');
  useEffect(() => {
    if (caregiver) router.replace(target);
  }, [caregiver, router, target]);
  return caregiver ? <Skeleton className="h-40" /> : <DailyReportBoard />;
}

export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.read']}>
      <Reports />
    </RequireAccess>
  );
}
