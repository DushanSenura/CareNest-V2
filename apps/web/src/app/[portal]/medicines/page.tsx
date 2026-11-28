'use client';

import type { MedicationEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  createMedicationSchema,
  MEDICATION_FORMS,
  updateMedicationSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { choices } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

const shape = {
  name: z.string(),
  strength: z.string(),
  form: z.string(),
  unit: z.string(),
  ingredients: z.string(),
  manufacturer: z.string(),
  supplier: z.string(),
  storage: z.string(),
};
const toBody = (values: Record<string, unknown>) => ({
  ...values,
  ingredients: String(values.ingredients)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
});

/** The form keeps ingredients as text; the shared schema receives the list. */
const formSchema = (editing: MedicationEntry | null) =>
  z
    .object({ ...shape, ...(editing ? { active: z.boolean(), version: z.number() } : {}) })
    .superRefine((values, context) => {
      const schema = editing ? updateMedicationSchema : createMedicationSchema;
      for (const issue of schema.safeParse(toBody(values)).error?.issues ?? []) {
        context.addIssue({
          code: 'custom',
          path: issue.path.slice(0, 1),
          message: issue.message,
        });
      }
    });

const fields: FieldConfig[] = [
  { name: 'name', label: 'Medication name' },
  { name: 'strength', label: 'Strength' },
  { name: 'form', label: 'Form', type: 'select', options: choices(MEDICATION_FORMS) },
  {
    name: 'unit',
    label: 'Measurement unit',
    hint: 'What one quantity counts, such as tablet or ml',
  },
  {
    name: 'ingredients',
    label: 'Active ingredients',
    hint: 'Separated by commas. Compared with recorded allergies.',
  },
  { name: 'manufacturer', label: 'Manufacturer' },
  { name: 'supplier', label: 'Supplier' },
  { name: 'storage', label: 'Storage requirements' },
];

function Medicines() {
  const { can } = useUser();
  const save = useSave();
  const [dialog, setDialog] = useState<'new' | MedicationEntry | null>(null);
  const editing = dialog && dialog !== 'new' ? dialog : null;
  const manages = can('medications.dispense');
  return (
    <>
      <ResourceList<MedicationEntry>
        title="Medication catalogue"
        path="medication/catalogue"
        searchLabel="Search by name"
        create={manages ? { label: 'Add medicine', onClick: () => setDialog('new') } : undefined}
        renderItem={(item) => (
          <article className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <h2 className="font-medium">
                {item.name} {item.strength} {humanise(item.form).toLowerCase()}
              </h2>
              <p className="text-muted-foreground">
                Per {item.unit}
                {item.ingredients.length > 0 && ` · ${item.ingredients.join(', ')}`}
                {item.manufacturer && ` · ${item.manufacturer}`}
                {item.supplier && ` · supplied by ${item.supplier}`}
              </p>
              {item.storage && <p className="text-muted-foreground">Storage: {item.storage}</p>}
            </div>
            <span className="flex items-center gap-2">
              {!item.active && <Badge>Not in use</Badge>}
              {manages && (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Edit: ${item.name} ${item.strength}`}
                  onClick={() => setDialog(item)}
                >
                  Edit
                </Button>
              )}
            </span>
          </article>
        )}
      />
      {dialog && (
        <EntityDialog
          title={editing ? 'Edit medicine' : 'Add medicine'}
          description={
            editing
              ? 'Name, strength, form and unit cannot change once stock or prescriptions exist.'
              : undefined
          }
          submitLabel="Save medicine"
          schema={formSchema(editing)}
          fields={[
            ...fields,
            ...(editing
              ? [
                  {
                    name: 'active',
                    label: 'In use',
                    type: 'boolean' as const,
                    options: [
                      { value: 'true', label: 'Yes' },
                      { value: 'false', label: 'No' },
                    ],
                  },
                ]
              : []),
          ]}
          defaults={{
            name: editing?.name ?? '',
            strength: editing?.strength ?? '',
            form: editing?.form ?? 'TABLET',
            unit: editing?.unit ?? '',
            ingredients: editing?.ingredients.join(', ') ?? '',
            manufacturer: editing?.manufacturer ?? '',
            supplier: editing?.supplier ?? '',
            storage: editing?.storage ?? '',
            ...(editing ? { active: editing.active, version: editing.version } : {}),
          }}
          onSubmit={(values) =>
            editing
              ? save(
                  'PATCH',
                  `/medication/catalogue/${editing.id}`,
                  toBody(values as Record<string, unknown>),
                  'Medicine saved.',
                )
              : save(
                  'POST',
                  '/medication/catalogue',
                  toBody(values as Record<string, unknown>),
                  'Medicine added.',
                )
          }
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

export default function MedicinesPage() {
  return (
    <RequireAccess anyOf={['medication_stock.read', 'medications.dispense']}>
      <Medicines />
    </RequireAccess>
  );
}
