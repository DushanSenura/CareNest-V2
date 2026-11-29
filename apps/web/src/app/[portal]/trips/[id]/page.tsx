'use client';

import type { TripDetail } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded } from '@/features/platform/section';
import { TripView } from '@/features/engagement/transport';
import { getData } from '@/lib/api';

function Detail() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useQuery({
    queryKey: ['transport', id],
    queryFn: ({ signal }) => getData<TripDetail>(`/transport/trips/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('trips')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All trips
      </Link>
      <Loaded query={record}>{(data) => <TripView trip={data} />}</Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess
      anyOf={['transportation.read', 'transportation.request', 'transportation.manage']}
    >
      <Detail />
    </RequireAccess>
  );
}
