'use client';

import type { DailyBoard } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Tabs } from '@/components/navigation/tabs';
import { RequireAccess } from '@/features/auth/require-access';
import { ResidentDirectory } from '@/features/daily-care/directory';
import { CareInstructions } from '@/features/daily-care/instructions';
import { MonitoringCharts } from '@/features/daily-care/monitoring';
import { DailySummary } from '@/features/daily-care/summary';
import { CareRounds } from '@/features/daily-care/rounds/rounds';
import { CareTimeline } from '@/features/daily-care/timeline';
import { BasicReport } from '@/features/daily-reports/basic-report';
import { Loaded, PageTitle } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';

/** Today's care of each resident: the care rounds, and the one-page basic report. */
function DailyCare() {
  const params = useSearchParams();
  // The server's date for the caller's facility; the first answer supplies it.
  const first = useQuery({
    queryKey: ['daily-reports', 'today'],
    refetchInterval: 60_000,
    queryFn: ({ signal }) => getData<DailyBoard>('/daily-reports?pageSize=1', signal),
  });
  const today = first.data?.date;
  const [tab, setTab] = useState(params.get('resident') ? 'rounds' : 'directory');
  const [resident, setResident] = useState(params.get('resident'));
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageTitle
        title="Daily care"
        description={
          today ? `Daily report for ${formatDay(today)}. It locks at midnight.` : 'Daily report.'
        }
      />
      {today ? (
        <Tabs
          label="Parts of the day"
          selected={tab}
          onSelect={setTab}
          tabs={[
            {
              key: 'directory',
              label: 'Residents',
              content: (
                <ResidentDirectory
                  onOpen={(id) => {
                    setResident(id);
                    setTab('rounds');
                  }}
                />
              ),
            },
            {
              key: 'rounds',
              label: 'Care rounds',
              content: <CareRounds key={`${today}-${resident}`} initial={resident} />,
            },
            {
              key: 'timeline',
              label: 'Care timeline',
              content: <CareTimeline key={`${today}-${resident}`} initial={resident} />,
            },
            {
              key: 'summary',
              label: 'Daily summary',
              content: <DailySummary key={`${today}-${resident}`} initial={resident} />,
            },
            {
              key: 'charts',
              label: 'Monitoring charts',
              content: <MonitoringCharts key={`${today}-${resident}`} initial={resident} />,
            },
            {
              key: 'instructions',
              label: 'Care instructions',
              content: <CareInstructions key={`${today}-${resident}`} initial={resident} />,
            },
            {
              key: 'basic',
              label: 'Basic report',
              content: <BasicReport key={`${today}-${resident}`} date={today} initial={resident} />,
            },
          ]}
        />
      ) : (
        <Loaded query={first}>{() => null}</Loaded>
      )}
    </div>
  );
}

export default function DailyCarePage() {
  return (
    <RequireAccess anyOf={['daily_care.read', 'daily_reports.add_medical_entry']}>
      <DailyCare />
    </RequireAccess>
  );
}
