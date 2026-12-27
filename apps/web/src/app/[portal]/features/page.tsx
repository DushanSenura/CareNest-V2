'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Features } from '@/features/flags/features';
import { PageTitle } from '@/features/platform/section';

export default function FeaturesPage() {
  return (
    <RequireAccess anyOf={['facilities.manage', 'platform_settings.manage']}>
      <div className="grid gap-4">
        <PageTitle
          title="Features"
          description="Turn optional modules on or off. Care, medication, incidents and alerts are always on."
        />
        <Features />
      </div>
    </RequireAccess>
  );
}
