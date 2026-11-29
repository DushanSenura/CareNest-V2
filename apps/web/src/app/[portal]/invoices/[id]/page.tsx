'use client';

import type { InvoiceDetail } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { InvoiceView } from '@/features/finance/billing';
import { getData } from '@/lib/api';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useQuery({
    queryKey: ['finance/invoice', id],
    queryFn: ({ signal }) => getData<InvoiceDetail>(`/finance/invoices/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('invoices')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All invoices
      </Link>
      <Loaded query={record}>{(data) => <InvoiceView invoice={data} />}</Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess anyOf={['billing.read']}>
      <Detail />
    </RequireAccess>
  );
}
