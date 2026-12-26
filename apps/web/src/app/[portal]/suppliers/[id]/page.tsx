'use client';

import type { SupplierDetail } from '@carenest/types';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useRecords } from '@/components/forms/record-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { SupplierView } from '@/features/inventory/supplier';
import { Loaded } from '@/features/platform/section';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  // Keyed under the list's path, so that saving refreshes it.
  const record = useRecords<SupplierDetail>(`procurement/suppliers/${id}`);
  return (
    <div className="grid gap-4">
      <Link
        href={href('suppliers')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Suppliers
      </Link>
      <Loaded query={record}>{(data) => <SupplierView supplier={data} />}</Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess
      anyOf={['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage']}
    >
      <Detail />
    </RequireAccess>
  );
}
