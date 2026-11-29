'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Devices } from '@/features/remote-care/devices';

export default function Page() {
  return (
    <RequireAccess anyOf={['devices.read']}>
      <Devices />
    </RequireAccess>
  );
}
