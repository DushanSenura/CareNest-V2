'use client';

import { Tabs } from '@/components/navigation/tabs';
import { RequireAccess } from '@/features/auth/require-access';
import { CredentialsList } from '@/features/hr/credentials';
import { ComplianceList, RequirementsPanel } from '@/features/hr/training';
import { PageTitle } from '@/features/platform/section';

export default function CredentialsPage() {
  return (
    <RequireAccess anyOf={['training.manage', 'certifications.manage']}>
      <div className="grid gap-4">
        <PageTitle title="Training and certifications" />
        <Tabs
          label="Training and certifications"
          tabs={[
            {
              key: 'records',
              label: 'Records',
              content: <CredentialsList title="Records" headingLevel="h2" />,
            },
            { key: 'requirements', label: 'Requirements', content: <RequirementsPanel /> },
            { key: 'outstanding', label: 'Outstanding', content: <ComplianceList /> },
          ]}
        />
      </div>
    </RequireAccess>
  );
}
