'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { RequireAccess } from '@/features/auth/require-access';
import { RecordsList } from '@/features/clinical/records-list';
import { CLINICAL_READ } from '@/features/clinical/shared';

function Records() {
  const params = useSearchParams();
  return (
    <RecordsList
      initialKind={params.get('kind') ?? ''}
      initialPending={params.get('pending') === 'true'}
    />
  );
}

export default function RecordsPage() {
  return (
    <RequireAccess anyOf={CLINICAL_READ}>
      <Suspense>
        <Records />
      </Suspense>
    </RequireAccess>
  );
}
