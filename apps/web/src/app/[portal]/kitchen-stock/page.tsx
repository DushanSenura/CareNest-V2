'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { KitchenStockPage } from '@/features/meals/kitchen';

export default function Page() {
  return (
    <RequireAccess anyOf={['kitchen.manage', 'inventory.read']}>
      <KitchenStockPage />
    </RequireAccess>
  );
}
