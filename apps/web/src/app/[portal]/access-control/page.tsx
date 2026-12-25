'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { AccessControl } from '@/features/access-control/access-control';

export default function Page() {
  return (
    <RequireAccess anyOf={['access_overrides.manage']}>
      <AccessControl />
    </RequireAccess>
  );
}
