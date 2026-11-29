'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Fleet } from '@/features/engagement/transport';

export default function Page() {
  return (
    <RequireAccess anyOf={['transportation.read', 'transportation.manage']}>
      <Fleet />
    </RequireAccess>
  );
}
