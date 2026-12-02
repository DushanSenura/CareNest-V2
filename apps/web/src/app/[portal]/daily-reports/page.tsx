'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { PageTitle } from '@/features/platform/section';
import { ReportList } from '@/features/daily-reports/report-list';
import { ReportSections } from '@/features/daily-reports/shared';

/** The reports still being written. Once their day ends they are saved, and move to Saved reports. */
export default function Page() {
  return (
    <RequireAccess anyOf={['daily_reports.read']}>
      <div className="grid gap-4">
        <PageTitle
          title="Daily reports"
          description="Reports still being written. A report can be added to until midnight, then it is saved."
        />
        <ReportSections />
        <ReportList kind="DRAFT" embedded />
      </div>
    </RequireAccess>
  );
}
