'use client';

import type { CareTemplateDetail } from '@carenest/types';
import { createCarePlanSchema } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { today } from '@/features/residents/shared';
import { getData, send } from '@/lib/api';
import { useCareResidents } from './shared';

export function NewPlanDialog({
  residentId,
  onClose,
}: {
  residentId?: string;
  onClose: () => void;
}) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const residents = useCareResidents();
  const templates = useQuery({
    queryKey: ['care', 'templates'],
    queryFn: ({ signal }) => getData<CareTemplateDetail[]>('/care/templates', signal),
  });
  // Three months ahead, fixed when the dialog opens.
  const [review] = useState(() =>
    new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10),
  );
  if (!residents.data) return null;
  return (
    <EntityDialog
      title="New care plan"
      description="Saved as a draft. It applies once approved."
      submitLabel="Create draft"
      schema={createCarePlanSchema}
      fields={[
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Choose a resident',
          options: residents.data
            .filter((person) => !person.hasOpenPlan)
            .map((person) => ({
              value: person.id,
              label: `${person.name} · ${person.reference}`,
            })),
        },
        {
          name: 'templateId',
          label: 'Start from a template',
          type: 'select',
          placeholder: 'No template',
          options: (templates.data ?? [])
            .filter((template) => template.active)
            .map((template) => ({ value: template.id, label: template.name })),
        },
        { name: 'title', label: 'Plan title' },
        { name: 'startsOn', label: 'Start date', type: 'date' },
        { name: 'reviewOn', label: 'Review date', type: 'date' },
      ]}
      defaults={{
        residentId: residentId ?? null,
        templateId: null,
        title: 'Care plan',
        startsOn: today(),
        reviewOn: review,
      }}
      onSubmit={async (body) => {
        const created = await send<{ id: string }>('POST', '/care/plans', body);
        toast.success('Draft created.');
        await queryClient.invalidateQueries({ queryKey: ['care'] });
        router.push(`${href('care-plans')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}
