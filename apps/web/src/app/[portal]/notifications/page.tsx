'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Notifications } from '@/features/communication/notifications';

export default function Page() {
  return (
    <RequireAccess anyOf={['notifications.read']}>
      <Notifications />
    </RequireAccess>
  );
}
