'use client';

import { use } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { Conversation } from '@/features/communication/messages';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAccess anyOf={['messages.use']}>
      <Conversation id={id} />
    </RequireAccess>
  );
}
