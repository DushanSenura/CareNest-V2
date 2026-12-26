'use client';

import { NUTRITION_ENTRY_KINDS, nutritionEntrySchema } from '@carenest/validation';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { choices, today } from '@/features/residents/shared';

const now = () => new Date().toTimeString().slice(0, 5);

/** Food or drink between meals, or something noticed. It cannot be edited afterwards. */
export function IntakeDialog({
  resident,
  onClose,
}: {
  resident: { id: string; name: string };
  onClose: () => void;
}) {
  const save = useSave();
  return (
    <EntityDialog
      title="Record food, fluid or an observation"
      description={`${resident.name}. An entry cannot be changed afterwards.`}
      submitLabel="Save entry"
      schema={formSchema(
        {
          kind: z.string(),
          occurredOn: z.string(),
          occurredTime: z.string(),
          detail: z.string(),
          fluidMl: z.number().nullable(),
        },
        nutritionEntrySchema,
      )}
      fields={[
        { name: 'kind', label: 'Type', type: 'select', options: choices(NUTRITION_ENTRY_KINDS) },
        { name: 'occurredOn', label: 'Date', type: 'date' },
        { name: 'occurredTime', label: 'Time (HH:MM)' },
        { name: 'detail', label: 'What was taken or noticed', type: 'textarea' },
        {
          name: 'fluidMl',
          label: 'Fluid taken (ml)',
          type: 'number',
          hidden: (v) => v.kind === 'OBSERVATION',
        },
      ]}
      defaults={{
        kind: 'FLUID',
        occurredOn: today(),
        occurredTime: now(),
        detail: '',
        fluidMl: null,
      }}
      onSubmit={(values) =>
        save('POST', `/nutrition/residents/${resident.id}/entries`, values, 'Entry saved.')
      }
      onClose={onClose}
    />
  );
}
