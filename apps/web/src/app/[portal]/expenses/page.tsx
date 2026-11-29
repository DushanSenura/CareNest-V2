'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { ExpensesPage } from '@/features/finance/books';

export default function Page() {
  return (
    <RequireAccess anyOf={['expenses.manage', 'billing.manage']}>
      <ExpensesPage />
    </RequireAccess>
  );
}
