'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { BackupPolicyPanel } from '@/features/reporting/backup-policy';
import { Backups } from '@/features/reporting/security';

function PolicyWhereAllowed() {
  return useUser().can('platform_settings.manage') ? <BackupPolicyPanel /> : null;
}

export default function Page() {
  return (
    <RequireAccess anyOf={['backups.manage']}>
      <div className="grid gap-4">
        <Backups />
        <PolicyWhereAllowed />
      </div>
    </RequireAccess>
  );
}
