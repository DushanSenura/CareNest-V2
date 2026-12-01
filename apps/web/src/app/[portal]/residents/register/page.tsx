'use client';

import type { RegistrationDetail } from '@carenest/types';
import { Skeleton } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { Loaded } from '@/features/platform/section';
import { NewRegistration } from '@/features/residents/registration/new-registration';
import { RegistrationWizard } from '@/features/residents/registration/wizard';
import { getData } from '@/lib/api';

function Draft({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['registration', id],
    // Always read afresh on opening: the form starts from what the server holds.
    gcTime: 0,
    queryFn: ({ signal }) => getData<RegistrationDetail>(`/admissions/registrations/${id}`, signal),
  });
  // A failed refresh must not take the form, and what is typed in it, off the screen.
  if (query.data) return <RegistrationWizard key={query.data.id} registration={query.data} />;
  return (
    <Loaded query={query} pending={<Skeleton className="h-96" />}>
      {() => null}
    </Loaded>
  );
}

/** The registration form: blank, or the saved registration named in the address. */
function Register() {
  const id = useSearchParams().get('id');
  return id ? <Draft key={id} id={id} /> : <NewRegistration />;
}

export default function RegisterResidentPage() {
  return (
    <RequireAccess anyOf={['residents.register']}>
      <Register />
    </RequireAccess>
  );
}
