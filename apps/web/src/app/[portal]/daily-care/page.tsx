'use client';

import type { DailyBoard } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { BasicReport } from '@/features/daily-reports/basic-report';
import { Loaded, PageTitle } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';

/** The basic daily report of each resident. */
function DailyCare() {
  const params = useSearchParams();
  // The server's date for the caller's facility; the first answer supplies it.
  const first = useQuery({
    queryKey: ['daily-reports', 'today'],
    refetchInterval: 60_000,
    queryFn: ({ signal }) => getData<DailyBoard>('/daily-reports?pageSize=1', signal),
  });
  const today = first.data?.date;
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageTitle
        title="Daily care"
        description={
          today ? `Daily report for ${formatDay(today)}. It locks at midnight.` : 'Daily report.'
        }
      />
      {today ? (
        <BasicReport key={today} date={today} initial={params.get('resident')} />
      ) : (
        <Loaded query={first}>{() => null}</Loaded>
      )}
    </div>
  );
}

export default function DailyCarePage() {
  return (
    <RequireAccess anyOf={['daily_care.read']}>
      <DailyCare />
    </RequireAccess>
  );
}
