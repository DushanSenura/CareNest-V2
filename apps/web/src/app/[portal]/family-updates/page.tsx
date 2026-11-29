'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { FamilyUpdates } from '@/features/family/staff';

export default function Page() {
  return (
    <RequireAccess
      anyOf={['family_updates.write', 'family_updates.publish', 'family_access.manage']}
    >
      <FamilyUpdates />
    </RequireAccess>
  );
}
