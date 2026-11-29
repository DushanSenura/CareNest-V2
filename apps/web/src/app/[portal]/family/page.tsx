'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { MyResidents } from '@/features/family/portal';

export default function Page() {
  return (
    <RequireAccess anyOf={['linked_resident.read']}>
      <MyResidents />
    </RequireAccess>
  );
}
