'use client';

import { use } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { Device } from '@/features/remote-care/devices';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAccess anyOf={['devices.read']}>
      <Device id={id} />
    </RequireAccess>
  );
}
