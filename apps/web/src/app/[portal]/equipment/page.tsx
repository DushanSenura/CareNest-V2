'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { EquipmentList } from '@/features/rehab/equipment';

export default function Page() {
  return (
    <RequireAccess anyOf={['rehabilitation.read']}>
      <EquipmentList />
    </RequireAccess>
  );
}
