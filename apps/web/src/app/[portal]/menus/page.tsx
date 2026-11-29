'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Menus } from '@/features/meals/menus';

export default function Page() {
  return (
    <RequireAccess anyOf={['meals.read', 'kitchen.manage', 'menus.approve']}>
      <Menus />
    </RequireAccess>
  );
}
