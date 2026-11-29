'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle } from '@/features/platform/section';
import { ResidentNutrition, useNutritionRecord } from '@/features/meals/nutrition-record';

function Nutrition() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useNutritionRecord(id);
  return (
    <div className="grid gap-4">
      <Link
        href={href('diets')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Diet requirements
      </Link>
      <Loaded query={record}>
        {({ resident }) => (
          <>
            <PageTitle title={resident.name} description="Nutrition and diet" />
            <ResidentNutrition residentId={id} />
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAccess anyOf={['nutrition.read']}>
      <Nutrition />
    </RequireAccess>
  );
}
