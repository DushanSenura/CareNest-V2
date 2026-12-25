'use client';

import { Tabs } from '@/components/navigation/tabs';
import { RequireAccess } from '@/features/auth/require-access';
import { AttendanceList, AttendanceMonths } from '@/features/hr/attendance';
import { PageTitle } from '@/features/platform/section';

export default function AttendancePage() {
  return (
    <RequireAccess anyOf={['attendance.read', 'attendance.manage']}>
      <div className="grid gap-4">
        <PageTitle title="Attendance" />
        <Tabs
          label="Attendance"
          tabs={[
            {
              key: 'entries',
              label: 'Entries',
              content: <AttendanceList title="Entries" headingLevel="h2" />,
            },
            { key: 'months', label: 'Monthly summary', content: <AttendanceMonths /> },
          ]}
        />
      </div>
    </RequireAccess>
  );
}
