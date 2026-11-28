'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { VitalsList } from '@/features/clinical/vitals';

function Vitals() {
  return <VitalsList initialFlagged={useSearchParams().get('flagged') === 'true'} />;
}

export default function VitalsPage() {
  return (
    <RequireAccess anyOf={['vitals.read']}>
      <Suspense>
        <Vitals />
      </Suspense>
    </RequireAccess>
  );
}
