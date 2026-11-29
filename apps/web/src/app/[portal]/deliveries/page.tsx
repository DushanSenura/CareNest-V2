'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Deliveries } from '@/features/engagement/reception';

export default function Page() {
  return (
    <RequireAccess anyOf={['visitors.manage']}>
      <Deliveries />
    </RequireAccess>
  );
}
