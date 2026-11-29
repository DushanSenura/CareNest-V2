'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { TestRoles } from '@/features/navigation/test-roles';

export default function Page() {
  return (
    // Only the platform administrator holds this permission.
    <RequireAccess anyOf={['platform.monitor']}>
      <TestRoles />
    </RequireAccess>
  );
}
