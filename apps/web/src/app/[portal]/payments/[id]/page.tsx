'use client';

import type { PaymentDetail } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { PaymentView } from '@/features/finance/payments';
import { getData } from '@/lib/api';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useQuery({
    queryKey: ['finance/payment', id],
    queryFn: ({ signal }) => getData<PaymentDetail>(`/finance/payments/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('payments')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All payments
      </Link>
      <Loaded query={record}>{(data) => <PaymentView payment={data} />}</Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read', 'payments.record']}>
      <Detail />
    </RequireAccess>
  );
}
