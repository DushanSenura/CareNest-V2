'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Backups } from '@/features/reporting/security';

export default function Page() {
  return (
    <RequireAccess anyOf={['backups.manage']}>
      <Backups />
    </RequireAccess>
  );
}
