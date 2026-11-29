'use client';

import { use } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { FamilyResident } from '@/features/family/portal';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAccess anyOf={['linked_resident.read']}>
      <FamilyResident id={id} />
    </RequireAccess>
  );
}
