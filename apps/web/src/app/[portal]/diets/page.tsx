'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { DietRequirements } from '@/features/meals/diets';

export default function Page() {
  return (
    <RequireAccess anyOf={['diet_requirements.read', 'nutrition.read']}>
      <DietRequirements />
    </RequireAccess>
  );
}
