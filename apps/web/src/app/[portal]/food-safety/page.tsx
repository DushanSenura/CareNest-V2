'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { FoodSafetyPage } from '@/features/meals/kitchen';

export default function Page() {
  return (
    <RequireAccess anyOf={['kitchen.manage']}>
      <FoodSafetyPage />
    </RequireAccess>
  );
}
