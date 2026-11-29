'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { MealOrders } from '@/features/meals/orders';

export default function Page() {
  return (
    <RequireAccess anyOf={['meals.read']}>
      <MealOrders />
    </RequireAccess>
  );
}
