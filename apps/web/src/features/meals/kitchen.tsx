'use client';

import type { FoodSafety, KitchenLog, KitchenStockEntry } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  CHECK_FREQUENCIES,
  checkScheduleSchema,
  foodWasteSchema,
  KITCHEN_MOVEMENT_KINDS,
  kitchenMovementSchema,
  kitchenReorderSchema,
  MEAL_PERIODS,
  mealPeriodLabel,
  SAFETY_CHECK_KINDS,
  safetyCheckSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { useIngredients } from './recipes';
import { useFacilityChoice, useMealOptions } from './shared';

type Facility = { id: string; name: string; today: string };

function useKitchen<T>(path: string, facilityId: string | undefined) {
  return useQuery({
    queryKey: ['kitchen', path, facilityId],
    enabled: !!facilityId,
    queryFn: ({ signal }) => getData<T>(`/kitchen/${path}?facilityId=${facilityId}`, signal),
  });
}

function MovementDialog({
  facility,
  ingredientId,
  onClose,
}: {
  facility: Facility;
  ingredientId?: string;
  onClose: () => void;
}) {
  const save = useSave();
  const ingredients = useIngredients();
  if (!ingredients.data) return null;
  return (
    <EntityDialog
      title="Record a stock movement"
      description={facility.name}
      submitLabel="Save movement"
      schema={formSchema(
        {
          facilityId: z.string(),
          ingredientId: z.string().nullable(),
          kind: z.string(),
          quantity: z.number().nullable(),
          increase: z.boolean(),
          expiresOn: z.string(),
          reason: z.string(),
        },
        kitchenMovementSchema,
      )}
      fields={[
        {
          name: 'ingredientId',
          label: 'Ingredient',
          type: 'select',
          placeholder: 'Choose an ingredient',
          options: ingredients.data.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` })),
        },
        {
          name: 'kind',
          label: 'What happened',
          type: 'select',
          options: choices(KITCHEN_MOVEMENT_KINDS),
        },
        {
          name: 'increase',
          label: 'Adjustment direction',
          type: 'boolean',
          hidden: (v) => v.kind !== 'ADJUSTMENT',
          options: [
            { value: 'true', label: 'Add to stock' },
            { value: 'false', label: 'Take from stock' },
          ],
        },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        {
          name: 'expiresOn',
          label: 'Expiry date',
          type: 'date',
          hidden: (v) => v.kind !== 'RECEIVED',
        },
        { name: 'reason', label: 'Reason or reference' },
      ]}
      defaults={{
        facilityId: facility.id,
        ingredientId: ingredientId ?? null,
        kind: 'RECEIVED',
        quantity: null,
        increase: false,
        expiresOn: '',
        reason: '',
      }}
      onSubmit={(body) => save('POST', '/kitchen/stock/movements', body, 'Stock updated.')}
      onClose={onClose}
    />
  );
}

export function KitchenStockPage() {
  const { can } = useUser();
  const manages = can('kitchen.manage');
  const save = useSave();
  const options = useMealOptions();
  // Inventory readers without a kitchen role cannot ask for meal options.
  const { facility, picker } = useFacilityChoice(options.data?.facilities);
  const stock = useKitchen<KitchenStockEntry[]>('stock', facility?.id);
  const log = useKitchen<KitchenLog>('log', facility?.id);
  const [open, setOpen] = useState<
    | { kind: 'move'; ingredientId?: string }
    | { kind: 'reorder'; row: KitchenStockEntry }
    | { kind: 'waste' }
    | null
  >(null);
  const close = () => setOpen(null);
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Kitchen stock"
        description="Quantities change only through recorded movements."
      />
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        {manages && (
          <>
            <Button onClick={() => setOpen({ kind: 'move' })}>Record movement</Button>
            <Button variant="secondary" onClick={() => setOpen({ kind: 'waste' })}>
              Record food waste
            </Button>
          </>
        )}
      </div>
      <Panel title="In stock">
        <Loaded query={stock}>
          {(rows) =>
            rows.length === 0 ? (
              <EmptyState title="Nothing recorded in stock" />
            ) : (
              <ul aria-label="Stock levels" className="divide-y text-sm">
                {rows.map((row) => (
                  <li
                    key={row.ingredient.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div>
                      <p className="font-medium">{row.ingredient.name}</p>
                      <p className="text-muted-foreground">
                        {row.quantity} {row.ingredient.unit}
                        {row.reorderLevel !== null && ` · reorder at ${row.reorderLevel}`}
                        {row.earliestExpiry &&
                          ` · check expiry from ${formatDay(row.earliestExpiry)}`}
                      </p>
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      {row.low && <Badge tone="warning">Low stock</Badge>}
                      {manages && (
                        <>
                          <Button
                            variant="secondary"
                            aria-label={`Move: ${row.ingredient.name}`}
                            onClick={() =>
                              setOpen({ kind: 'move', ingredientId: row.ingredient.id })
                            }
                          >
                            Move
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Reorder level: ${row.ingredient.name}`}
                            onClick={() => setOpen({ kind: 'reorder', row })}
                          >
                            Reorder level
                          </Button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      <Loaded query={log}>
        {({ movements, waste }) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Movements">
              {movements.length === 0 ? (
                <EmptyState title="No movements yet" />
              ) : (
                <ul aria-label="Stock movements" className="divide-y text-sm">
                  {movements.map((row) => (
                    <li key={row.id} className="py-2">
                      <p className="font-medium">
                        {humanise(row.kind)}: {row.ingredient} {row.quantity > 0 ? '+' : ''}
                        {row.quantity} {row.unit}
                      </p>
                      <p className="text-muted-foreground">
                        Balance {row.balanceAfter} · {row.by} · {formatDateTime(row.at)}
                        {row.reason && ` · ${row.reason}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Food waste">
              {waste.length === 0 ? (
                <EmptyState title="No waste recorded" />
              ) : (
                <ul aria-label="Food waste" className="divide-y text-sm">
                  {waste.map((row) => (
                    <li key={row.id} className="py-2">
                      <p className="font-medium">
                        {row.description}: {row.kilograms} kg
                      </p>
                      <p className="text-muted-foreground">
                        {formatDay(row.date)}
                        {row.period && ` · ${humanise(row.period)}`} · {row.reason} · {row.by}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}
      </Loaded>
      {open?.kind === 'move' && facility && (
        <MovementDialog facility={facility} ingredientId={open.ingredientId} onClose={close} />
      )}
      {open?.kind === 'reorder' && facility && (
        <EntityDialog
          title="Reorder level"
          description={open.row.ingredient.name}
          submitLabel="Save level"
          schema={formSchema(
            {
              facilityId: z.string(),
              ingredientId: z.string(),
              reorderLevel: z.number({ error: 'Enter a number' }),
            },
            kitchenReorderSchema,
          )}
          fields={[{ name: 'reorderLevel', label: 'Warn at or below', type: 'number' }]}
          defaults={{
            facilityId: facility.id,
            ingredientId: open.row.ingredient.id,
            reorderLevel: open.row.reorderLevel,
          }}
          onSubmit={(body) =>
            save('PUT', '/kitchen/stock/reorder-level', body, 'Reorder level saved.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'waste' && facility && (
        <EntityDialog
          title="Record food waste"
          description="This does not change stock. Record wasted ingredients as a stock movement."
          submitLabel="Save waste"
          schema={formSchema(
            {
              facilityId: z.string(),
              wasteDate: z.string(),
              period: z.string().nullable(),
              description: z.string(),
              kilograms: z.number().nullable(),
              reason: z.string(),
            },
            foodWasteSchema,
          )}
          fields={[
            { name: 'wasteDate', label: 'Date', type: 'date' },
            {
              name: 'period',
              label: 'Meal',
              type: 'select',
              placeholder: 'Not tied to a meal',
              options: MEAL_PERIODS.map((value) => ({ value, label: mealPeriodLabel(value) })),
            },
            { name: 'description', label: 'What was thrown away' },
            { name: 'kilograms', label: 'Weight (kg)', type: 'number' },
            { name: 'reason', label: 'Reason' },
          ]}
          defaults={{
            facilityId: facility.id,
            wasteDate: facility.today,
            period: null,
            description: '',
            kilograms: null,
            reason: '',
          }}
          onSubmit={(body) => save('POST', '/kitchen/waste', body, 'Waste recorded.')}
          onClose={close}
        />
      )}
    </div>
  );
}

type Schedule = FoodSafety['schedules'][number];

export function FoodSafetyPage() {
  const { can } = useUser();
  const manages = can('kitchen.manage');
  const save = useSave();
  const options = useMealOptions();
  const { facility, picker } = useFacilityChoice(options.data?.facilities);
  const safety = useKitchen<FoodSafety>('safety', facility?.id);
  const [open, setOpen] = useState<
    { kind: 'check'; schedule?: Schedule } | { kind: 'schedule' } | null
  >(null);
  const close = () => setOpen(null);
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Food safety"
        description="Temperature, hygiene and cleaning checks, as recorded by staff."
      />
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        {manages && (
          <>
            <Button onClick={() => setOpen({ kind: 'check' })}>Record a check</Button>
            <Button variant="secondary" onClick={() => setOpen({ kind: 'schedule' })}>
              Add routine check
            </Button>
          </>
        )}
      </div>
      <Loaded query={safety}>
        {({ schedules, checks }) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Routine checks">
              {schedules.length === 0 ? (
                <EmptyState title="No routine checks set up" />
              ) : (
                <ul aria-label="Routine checks" className="divide-y text-sm">
                  {schedules.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <p className="font-medium">{row.name}</p>
                        <p className="text-muted-foreground">
                          {humanise(row.frequency)} · {humanise(row.kind)}
                          {(row.minimum !== null || row.maximum !== null) &&
                            ` · limits ${row.minimum ?? 'none'} to ${row.maximum ?? 'none'}`}
                        </p>
                      </div>
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone={row.due ? 'warning' : 'success'}>
                          {row.due ? 'Due' : 'Done'}
                        </Badge>
                        {manages && (
                          <>
                            <Button
                              variant="secondary"
                              aria-label={`Check: ${row.name}`}
                              onClick={() => setOpen({ kind: 'check', schedule: row })}
                            >
                              Check
                            </Button>
                            <ActionButton
                              label="Retire"
                              name={row.name}
                              path={`/kitchen/safety/schedules/${row.id}/retirement`}
                              body={{ version: row.version }}
                              message="Routine check retired."
                            />
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Recorded checks">
              {checks.length === 0 ? (
                <EmptyState title="No checks recorded" />
              ) : (
                <ul aria-label="Recorded checks" className="divide-y text-sm">
                  {checks.map((row) => (
                    <li key={row.id} className="grid gap-1 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{row.subject}</p>
                        <State
                          value={row.passed ? 'OK' : 'MISSED'}
                          label={row.passed ? 'Passed' : 'Failed'}
                        />
                      </div>
                      <p className="text-muted-foreground">
                        {row.reading !== null && `Reading ${row.reading} · `}
                        {row.by} · {formatDateTime(row.at)}
                      </p>
                      {row.action && <p>Action: {row.action}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}
      </Loaded>
      {open?.kind === 'schedule' && facility && (
        <EntityDialog
          title="Add routine check"
          submitLabel="Add check"
          schema={formSchema(
            {
              facilityId: z.string(),
              name: z.string(),
              kind: z.string(),
              frequency: z.string(),
              minimum: z.number().nullable(),
              maximum: z.number().nullable(),
            },
            checkScheduleSchema,
          )}
          fields={[
            { name: 'name', label: 'Name', hint: 'For example “Walk-in fridge”.' },
            { name: 'kind', label: 'Kind', type: 'select', options: choices(SAFETY_CHECK_KINDS) },
            {
              name: 'frequency',
              label: 'How often',
              type: 'select',
              options: choices(CHECK_FREQUENCIES),
            },
            {
              name: 'minimum',
              label: 'Lowest acceptable reading',
              type: 'number',
              hint: 'Set limits from your own food safety procedure.',
            },
            { name: 'maximum', label: 'Highest acceptable reading', type: 'number' },
          ]}
          defaults={{
            facilityId: facility.id,
            name: '',
            kind: 'TEMPERATURE',
            frequency: 'DAILY',
            minimum: null,
            maximum: null,
          }}
          onSubmit={(body) => save('POST', '/kitchen/safety/schedules', body, 'Check added.')}
          onClose={close}
        />
      )}
      {open?.kind === 'check' && facility && (
        <EntityDialog
          title="Record a check"
          description={open.schedule?.name}
          submitLabel="Save check"
          schema={formSchema(
            {
              facilityId: z.string(),
              scheduleId: z.string(),
              kind: z.string(),
              subject: z.string(),
              reading: z.number().nullable(),
              passed: z.boolean(),
              action: z.string(),
            },
            safetyCheckSchema,
          )}
          fields={[
            ...(open.schedule
              ? []
              : [
                  {
                    name: 'kind',
                    label: 'Kind',
                    type: 'select' as const,
                    options: choices(SAFETY_CHECK_KINDS),
                  },
                  { name: 'subject', label: 'What was checked' },
                ]),
            { name: 'reading', label: 'Reading', type: 'number' },
            {
              name: 'passed',
              label: 'Result',
              type: 'boolean',
              hint: 'A reading outside the limits is recorded as failed.',
              options: [
                { value: 'true', label: 'Passed' },
                { value: 'false', label: 'Failed' },
              ],
            },
            { name: 'action', label: 'Action taken, if it failed', type: 'textarea' },
          ]}
          defaults={{
            facilityId: facility.id,
            scheduleId: open.schedule?.id ?? '',
            kind: open.schedule?.kind ?? 'TEMPERATURE',
            subject: open.schedule?.name ?? '',
            reading: null,
            passed: true,
            action: '',
          }}
          onSubmit={(body) => save('POST', '/kitchen/safety/checks', body, 'Check recorded.')}
          onClose={close}
        />
      )}
    </div>
  );
}
