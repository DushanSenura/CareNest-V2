'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Conversations } from '@/features/communication/messages';

export default function Page() {
  return (
    <RequireAccess anyOf={['messages.use']}>
      <Conversations />
    </RequireAccess>
  );
}
