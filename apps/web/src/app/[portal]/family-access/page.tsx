'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { FamilyAccessAdmin } from '@/features/family/staff';

export default function Page() {
  return (
    <RequireAccess anyOf={['family_access.manage']}>
      <FamilyAccessAdmin />
    </RequireAccess>
  );
}
