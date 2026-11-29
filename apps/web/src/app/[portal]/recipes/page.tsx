'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Recipes } from '@/features/meals/recipes';

export default function Page() {
  return (
    <RequireAccess anyOf={['kitchen.manage', 'menus.approve']}>
      <Recipes />
    </RequireAccess>
  );
}
