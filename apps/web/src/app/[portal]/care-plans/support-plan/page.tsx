'use client';

import { useSearchParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { SupportPlan } from '@/features/care/support-plan';
import { PageTitle } from '@/features/platform/section';

function Page() {
  const params = useSearchParams();
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageTitle
        title="Interim support plan"
        description="Each resident’s standing care instructions, shown with their daily care."
      />
      <SupportPlan initial={params.get('resident') ?? ''} />
    </div>
  );
}

export default function SupportPlanPage() {
  return (
    <RequireAccess anyOf={['care_plans.read']}>
      <Page />
    </RequireAccess>
  );
}
