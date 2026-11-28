'use client';

import type { PrescriptionEntry } from '@carenest/types';
import {
  amendPrescriptionSchema,
  createPrescriptionSchema,
  MEDICATION_ROUTES,
} from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useResidentField } from '@/features/clinical/shared';
import { choices, today } from '@/features/residents/shared';
import { getData, send } from '@/lib/api';

interface Choice {
  id: string;
  name: string;
  strength: string;
  form: string;
  unit: string;
}

const text = z.string();
const shape = {
  residentId: z.string({ error: 'Choose a resident' }).min(1, 'Choose a resident'),
  medicationId: z.string({ error: 'Choose a medicine' }).min(1, 'Choose a medicine'),
  dose: text.trim(),
  route: text,
  asNeeded: z.boolean(),
  times: text,
  weekdays: z.array(text),
  indication: text,
  maxPerDay: text.trim(),
  minHoursBetween: text.trim(),
  instructions: text,
  startsOn: text,
  endsOn: text,
  reviewOn: text,
  allergyOverride: text,
  reason: text,
};
type Values = z.output<z.ZodObject<typeof shape>>;

/** What the API receives. Fields belonging to the other kind of prescription are left empty. */
function toBody(input: Values) {
  const values: Partial<Values> & Omit<Values, 'residentId' | 'reason'> = { ...input };
  delete values.residentId;
  delete values.reason;
  const { times, weekdays } = input;
  const scheduled = !values.asNeeded;

  return {
    ...values,
    times: scheduled ? times.split(/[\s,;]+/).filter(Boolean) : [],
    weekdays: scheduled ? weekdays.map(Number) : [],
    indication: values.asNeeded ? values.indication : '',
    maxPerDay: values.asNeeded ? values.maxPerDay : '',
    minHoursBetween: values.asNeeded ? values.minHoursBetween : '',
  };
}

const formSchema = (amending: boolean, version: number) =>
  z.object(shape).superRefine((values, context) => {
    const result = amending
      ? amendPrescriptionSchema.safeParse({ ...toBody(values), reason: values.reason, version })
      : createPrescriptionSchema.safeParse({ ...toBody(values), residentId: values.residentId });
    for (const issue of result.error?.issues ?? []) {
      // The API checks each time; the form shows one message under the field.
      const path = issue.path.slice(0, 1);
      if (path[0] !== 'residentId' && path[0] !== 'medicationId') {
        context.addIssue({ code: 'custom', path, message: issue.message });
      }
    }
  });

export function PrescriptionDialog({
  residentId,
  amending,
  onClose,
}: {
  residentId?: string;
  amending?: PrescriptionEntry;
  onClose: () => void;
}) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const resident = useResidentField(amending?.resident.id ?? residentId, true);
  const medicines = useQuery({
    queryKey: ['medication', 'choices'],
    queryFn: ({ signal }) => getData<Choice[]>('/medication/prescriptions/choices', signal),
  });
  const [review] = useState(() =>
    new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10),
  );
  if (!resident.ready || !medicines.data) return null;
  const prn = (values: Record<string, unknown>) => values.asNeeded === true;
  return (
    <EntityDialog
      title={amending ? 'Amend prescription' : 'New prescription'}
      description={
        amending
          ? 'The current prescription stops and this one replaces it. Both are kept.'
          : 'It applies from now. Pharmacy verifies it before anything is dispensed.'
      }
      submitLabel={amending ? 'Sign amendment' : 'Sign prescription'}
      schema={formSchema(!!amending, amending?.version ?? 1)}
      fields={[
        ...resident.field,
        {
          name: 'medicationId',
          label: 'Medicine',
          type: 'select',
          placeholder: 'Choose a medicine',
          options: medicines.data.map((m) => ({
            value: m.id,
            label: `${m.name} ${m.strength} ${m.form.toLowerCase()} (per ${m.unit})`,
          })),
        },
        { name: 'dose', label: 'Dose, in the medicine’s unit' },
        { name: 'route', label: 'Route', type: 'select', options: choices(MEDICATION_ROUTES) },
        {
          name: 'asNeeded',
          label: 'Kind',
          type: 'boolean',
          options: [
            { value: 'false', label: 'At set times' },
            { value: 'true', label: 'As needed' },
          ],
        },
        {
          name: 'times',
          label: 'Times',
          hint: '24-hour times separated by commas, such as 08:00, 20:00',
          hidden: prn,
        },
        {
          name: 'weekdays',
          label: 'Days',
          type: 'checks',
          hidden: prn,
          options: [
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ].map((label, index) => ({ value: String(index + 1), label })),
        },
        { name: 'indication', label: 'To be given for', hidden: (v) => !prn(v) },
        { name: 'maxPerDay', label: 'Most doses in 24 hours', hidden: (v) => !prn(v) },
        { name: 'minHoursBetween', label: 'Fewest hours between doses', hidden: (v) => !prn(v) },
        { name: 'instructions', label: 'Administration instructions', type: 'textarea' },
        { name: 'startsOn', label: 'Start date', type: 'date' },
        { name: 'endsOn', label: 'End date, if any', type: 'date' },
        { name: 'reviewOn', label: 'Review date', type: 'date' },
        {
          name: 'allergyOverride',
          label: 'Reason to prescribe despite an allergy',
          hint: 'Needed only if a recorded allergy matches this medicine.',
          type: 'textarea',
        },
        ...(amending
          ? [{ name: 'reason', label: 'Reason for the amendment', type: 'textarea' as const }]
          : []),
      ]}
      defaults={{
        ...resident.defaults,
        medicationId: amending?.medication.id ?? null,
        dose: String(amending?.dose ?? ''),
        route: amending?.route ?? 'ORAL',
        asNeeded: amending?.asNeeded ?? false,
        times: amending?.times.join(', ') || '08:00',
        weekdays: (amending?.weekdays.length ? amending.weekdays : [1, 2, 3, 4, 5, 6, 7]).map(
          String,
        ),
        indication: amending?.indication ?? '',
        maxPerDay: String(amending?.maxPerDay ?? ''),
        minHoursBetween: String(amending?.minHoursBetween ?? ''),
        instructions: amending?.instructions ?? '',
        startsOn: today(),
        endsOn: amending?.endsOn ?? '',
        reviewOn: amending && amending.reviewOn >= today() ? amending.reviewOn : review,
        allergyOverride: amending?.allergyOverride ?? '',
        reason: '',
      }}
      onSubmit={async (raw) => {
        const values = raw as Values;
        const created = amending
          ? await send<{ id: string }>(
              'POST',
              `/medication/prescriptions/${amending.id}/amendments`,
              { ...toBody(values), reason: values.reason, version: amending.version },
            )
          : await send<{ id: string }>('POST', '/medication/prescriptions', {
              ...toBody(values),
              residentId: values.residentId,
            });
        toast.success(amending ? 'Prescription amended.' : 'Prescription signed.');
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) => String(queryKey[0]).startsWith('medication'),
        });
        router.push(`${href('prescriptions')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}
