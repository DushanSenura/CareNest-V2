'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { StockPage } from '@/features/inventory/stock';

export default function Page() {
  return (
    <RequireAccess anyOf={['inventory.read']}>
      <StockPage />
    </RequireAccess>
  );
}
