'use client';

import type { PurchaseOrderDetail } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { OrderView } from '@/features/inventory/procurement';
import { getData } from '@/lib/api';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useQuery({
    queryKey: ['procurement/order', id],
    queryFn: ({ signal }) => getData<PurchaseOrderDetail>(`/procurement/orders/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('purchase-orders')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All purchase orders
      </Link>
      <Loaded query={record}>{(data) => <OrderView order={data} />}</Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess
      anyOf={['procurement.manage', 'procurement.approve', 'inventory.manage', 'expenses.manage']}
    >
      <Detail />
    </RequireAccess>
  );
}
