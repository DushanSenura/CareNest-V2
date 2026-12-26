'use client';

import type { MealOrderEntry, MealSheet } from '@carenest/types';
import { Alert, Button, EmptyState, SelectField, TextField } from '@carenest/ui';
import {
  cancelOrderSchema,
  changeOrderSchema,
  MEAL_PERIODS,
  mealPeriodLabel,
  mealTimeSchema,
  reviewOrderSchema,
  serveOrderSchema,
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
import { today } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { IntakeDialog } from './intake';
import { useFacilityChoice, useMealOptions } from './shared';

type Kind = 'change' | 'review' | 'serve' | 'cancel';

function OrderDialog({
  kind,
  order,
  sheet,
  onClose,
}: {
  kind: Kind;
  order: MealOrderEntry;
  sheet: MealSheet;
  onClose: () => void;
}) {
  const save = useSave();
  const base = `/meals/orders/${order.id}`;
  const description = `${order.resident.name} · ${order.recipe.name}`;
  const { version } = order;
  if (kind === 'change') {
    return (
      <EntityDialog
        title="Change meal"
        description={description}
        submitLabel="Save meal"
        schema={changeOrderSchema}
        fields={[
          {
            name: 'recipeId',
            label: 'Dish from the approved menu',
            type: 'select',
            options: sheet.choices.map((c) => ({ value: c.id, label: c.name })),
          },
          { name: 'note', label: 'Note for the kitchen', type: 'textarea' },
        ]}
        defaults={{ recipeId: order.recipe.id, note: order.note ?? '', version }}
        onSubmit={(body) => save('PUT', base, body, 'Meal changed.')}
        onClose={onClose}
      />
    );
  }
  if (kind === 'review') {
    return (
      <EntityDialog
        title="Review dietary warnings"
        description={`${description}. ${order.warnings.join('. ')}.`}
        submitLabel="Accept this meal"
        schema={reviewOrderSchema}
        fields={[
          {
            name: 'note',
            label: 'Why this meal is acceptable',
            type: 'textarea',
            hint: 'If it is not acceptable, close this and change or cancel the meal.',
          },
        ]}
        defaults={{ note: '', version }}
        onSubmit={(body) => save('POST', `${base}/review`, body, 'Review recorded.')}
        onClose={onClose}
      />
    );
  }
  if (kind === 'cancel') {
    return (
      <EntityDialog
        title="Cancel meal"
        description={description}
        submitLabel="Cancel this meal"
        schema={cancelOrderSchema}
        fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
        defaults={{ reason: '', version }}
        onSubmit={(body) => save('POST', `${base}/cancellation`, body, 'Meal cancelled.')}
        onClose={onClose}
      />
    );
  }
  const prepared = order.status === 'PREPARED';
  const body = ({ outcome, ...values }: Record<string, unknown>) => ({
    ...values,
    delivered: outcome === 'DELIVERED',
    refused: outcome === 'REFUSED',
  });
  return (
    <EntityDialog
      title="Record meal"
      description={description}
      submitLabel="Save record"
      schema={formSchema(
        {
          outcome: z.string(),
          intakePercent: z.number().nullable(),
          fluidMl: z.number().nullable(),
          missedReason: z.string(),
          version: z.number(),
        },
        serveOrderSchema,
        body,
      )}
      fields={[
        {
          name: 'outcome',
          label: 'Outcome',
          type: 'select',
          hint: prepared ? undefined : 'Not yet prepared, so it cannot be recorded as delivered.',
          options: [
            ...(prepared ? [{ value: 'DELIVERED', label: 'Delivered' }] : []),
            { value: 'REFUSED', label: 'Refused by the resident' },
            { value: 'MISSED', label: 'Missed' },
          ],
        },
        {
          name: 'intakePercent',
          label: 'Amount eaten (%)',
          type: 'number',
          hidden: (v) => v.outcome !== 'DELIVERED',
        },
        { name: 'fluidMl', label: 'Fluid taken (ml)', type: 'number' },
        {
          name: 'missedReason',
          label: 'Why it was not eaten',
          type: 'textarea',
          hidden: (v) => v.outcome === 'DELIVERED',
        },
      ]}
      defaults={{
        outcome: prepared ? 'DELIVERED' : 'MISSED',
        intakePercent: null,
        fluidMl: null,
        missedReason: '',
        version,
      }}
      onSubmit={(values) =>
        save('POST', `${base}/service`, body(values as Record<string, unknown>), 'Meal recorded.')
      }
      onClose={onClose}
    />
  );
}

function ServiceTime({
  facilityId,
  period,
  time,
  onClose,
}: {
  facilityId: string;
  period: string;
  time: MealSheet['time'];
  onClose: () => void;
}) {
  const save = useSave();
  return (
    <EntityDialog
      title={`${mealPeriodLabel(period)} times`}
      description="Applies to every day at this facility."
      submitLabel="Save times"
      schema={mealTimeSchema}
      fields={[
        { name: 'prepareBy', label: 'Ready by (HH:MM)' },
        { name: 'serveAt', label: 'Served at (HH:MM)' },
      ]}
      defaults={{
        facilityId,
        period,
        prepareBy: time?.prepareBy ?? '',
        serveAt: time?.serveAt ?? '',
      }}
      onSubmit={(body) => save('PUT', '/meals/times', body, 'Times saved.')}
      onClose={onClose}
    />
  );
}

export function MealOrders() {
  const { can } = useUser();
  const options = useMealOptions();
  const { facility, picker } = useFacilityChoice(options.data?.facilities);
  const [chosenDate, setDate] = useState('');
  const date = chosenDate || facility?.today || today();
  const [period, setPeriod] = useState<string>('LUNCH');
  const [open, setOpen] = useState<{ kind: Kind; order: MealOrderEntry } | null>(null);
  const [noting, setNoting] = useState<MealOrderEntry['resident'] | null>(null);
  const [timing, setTiming] = useState(false);
  const sheet = useQuery({
    queryKey: ['meals', 'orders', facility?.id, date, period],
    enabled: !!facility && !!date,
    queryFn: ({ signal }) =>
      getData<MealSheet>(
        `/meals/orders?facilityId=${facility!.id}&mealDate=${date}&period=${period}`,
        signal,
      ),
  });
  const kitchen = can('kitchen.manage');
  const reviews = can('nutrition.manage') || can('allergies.manage');
  const serves = can('meals.serve');
  const changes = kitchen || serves || can('nutrition.manage');
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Meal orders"
        description="Warnings compare recorded names only. No warning does not prove a meal is safe."
      />
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        <TextField
          label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <SelectField label="Meal" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {MEAL_PERIODS.map((value) => (
            <option key={value} value={value}>
              {mealPeriodLabel(value)}
            </option>
          ))}
        </SelectField>
        {kitchen && facility && sheet.data?.menu === 'APPROVED' && date >= facility.today && (
          <ActionButton
            label="Order usual dish for everyone"
            path="/meals/orders/generation"
            body={{ facilityId: facility.id, mealDate: date, period }}
            message="Orders created for residents without one."
          />
        )}
      </div>
      <Loaded query={sheet}>
        {(data) => (
          <div className="grid gap-4">
            {data.menu !== 'APPROVED' && (
              <Alert>
                {data.menu === 'NONE'
                  ? 'No menu is planned for this day.'
                  : 'The menu for this day is waiting for approval.'}
              </Alert>
            )}
            <Panel
              title="Production list"
              action={
                kitchen && (
                  <Button variant="secondary" onClick={() => setTiming(true)}>
                    Set meal times
                  </Button>
                )
              }
            >
              <p className="text-sm text-muted-foreground">
                {data.time
                  ? `Ready by ${data.time.prepareBy}, served at ${data.time.serveAt}.`
                  : 'No preparation time is set for this meal.'}
              </p>
              {data.production.length === 0 ? (
                <EmptyState title="Nothing to prepare" />
              ) : (
                <ul aria-label="Production list" className="divide-y text-sm">
                  {data.production.map((line) => (
                    <li key={`${line.dish}:${line.texture}`} className="flex justify-between py-2">
                      <span>
                        {line.dish}
                        {line.texture && ` · ${humanise(line.texture)}`}
                      </span>
                      <span className="font-medium tabular-nums">{line.portions}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Orders">
              {data.orders.length === 0 ? (
                <EmptyState title="No meals ordered" />
              ) : (
                <ul aria-label="Meal orders" className="divide-y">
                  {data.orders.map((order) => {
                    const live = order.status === 'ORDERED' || order.status === 'PREPARED';
                    const button = (kind: Kind, label: string) => (
                      <Button
                        variant="secondary"
                        aria-label={`${label}: ${order.resident.name}`}
                        onClick={() => setOpen({ kind, order })}
                      >
                        {label}
                      </Button>
                    );
                    return (
                      <li key={order.id} className="grid gap-2 py-3 text-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">{order.resident.name}</p>
                            <p className="text-muted-foreground">
                              {order.recipe.name}
                              {order.room && ` · Room ${order.room}`}
                              {order.texture && ` · ${humanise(order.texture)} food`}
                              {order.fluids && ` · ${humanise(order.fluids)} fluids`}
                              {order.feedingAssistance && ` · ${humanise(order.feedingAssistance)}`}
                            </p>
                          </div>
                          <State value={order.status} />
                        </div>
                        {order.warnings.length > 0 && (
                          <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2">
                            <ul aria-label={`Warnings for ${order.resident.name}`}>
                              {order.warnings.map((warning) => (
                                <li key={warning} className="font-medium text-danger">
                                  {warning}
                                </li>
                              ))}
                            </ul>
                            <p>
                              {order.review
                                ? `Accepted by ${order.review.by}: ${order.review.note}`
                                : live
                                  ? 'Waiting for review by a nurse or nutritionist.'
                                  : 'Not reviewed.'}
                            </p>
                          </div>
                        )}
                        {order.note && <p>Note: {order.note}</p>}
                        {order.status === 'DELIVERED' && (
                          <p>
                            Served by {order.servedBy}
                            {order.intakePercent !== null && ` · ate ${order.intakePercent}%`}
                            {order.fluidMl !== null && ` · ${order.fluidMl} ml fluid`}
                          </p>
                        )}
                        {order.missedReason && (
                          <p>
                            {order.refused ? 'Refused' : 'Missed'}: {order.missedReason}
                          </p>
                        )}
                        {serves && (
                          <div>
                            <Button
                              variant="secondary"
                              aria-label={`Record intake between meals: ${order.resident.name}`}
                              onClick={() => setNoting(order.resident)}
                            >
                              Intake between meals
                            </Button>
                          </div>
                        )}
                        {live && (
                          <div className="flex flex-wrap gap-2">
                            {reviews &&
                              order.warnings.length > 0 &&
                              !order.review &&
                              button('review', 'Review warnings')}
                            {kitchen && order.status === 'ORDERED' && (
                              <ActionButton
                                label="Mark prepared"
                                name={order.resident.name}
                                path={`/meals/orders/${order.id}/preparation`}
                                body={{ version: order.version }}
                                message="Meal prepared."
                              />
                            )}
                            {serves && date <= facility!.today && button('serve', 'Record meal')}
                            {changes &&
                              order.status === 'ORDERED' &&
                              data.choices.length > 1 &&
                              button('change', 'Change dish')}
                            {kitchen && button('cancel', 'Cancel meal')}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            {data.requirements.length > 0 && (
              <Panel title="Ingredients needed">
                <ul aria-label="Ingredients needed" className="divide-y text-sm">
                  {data.requirements.map((row) => (
                    <li key={row.ingredient} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="font-medium">{row.ingredient}</span>
                      <span className={row.available < row.needed ? 'font-medium text-danger' : ''}>
                        {row.needed} {row.unit} needed · {row.available} {row.unit} in stock
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {open && <OrderDialog {...open} sheet={data} onClose={() => setOpen(null)} />}
            {noting && <IntakeDialog resident={noting} onClose={() => setNoting(null)} />}
            {timing && facility && (
              <ServiceTime
                facilityId={facility.id}
                period={period}
                time={data.time}
                onClose={() => setTiming(false)}
              />
            )}
          </div>
        )}
      </Loaded>
    </div>
  );
}
