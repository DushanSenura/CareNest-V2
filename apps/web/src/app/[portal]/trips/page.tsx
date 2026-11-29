'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { TripsList } from '@/features/engagement/transport';

export default function Page() {
  return (
    <RequireAccess
      anyOf={['transportation.read', 'transportation.request', 'transportation.manage']}
    >
      <TripsList />
    </RequireAccess>
  );
}
