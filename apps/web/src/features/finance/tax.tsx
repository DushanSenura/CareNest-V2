'use client';

import type { TaxRateEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  createTaxRateSchema,
  financeSettingsSchema,
  updateTaxRateSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Panel } from '@/features/platform/section';
import { useOwnFacility } from '@/features/schedule/shared';

const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

interface Settings {
  invoiceApproval: boolean;
  roomTaxRateId: string | null;
}

export function TaxRates() {
  const { can } = useUser();
  const manages = can('billing.manage');
  const save = useSave();
  const rates = useRecords<TaxRateEntry[]>('finance/tax-rates');
  const [open, setOpen] = useState<{ rate?: TaxRateEntry } | null>(null);
  const rate = open?.rate;
  const shape = { code: z.string(), name: z.string(), percent: z.number().nullable() };
  const defaults = {
    code: rate?.code ?? '',
    name: rate?.name ?? '',
    percent: rate ? Number(rate.percent) : null,
  };
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add tax rate
        </Button>
      )}
      <RecordList title="Tax rates" query={rates} empty="No tax rate set up">
        {(row) => (
          <>
            <p className="font-medium">
              {row.code} · {row.name} · {row.percent}%
            </p>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Not used</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit tax rate: ${row.code}`}
                  onClick={() => setOpen({ rate: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && (
        <EntityDialog
          title={rate ? 'Edit tax rate' : 'Add tax rate'}
          description="Tax is added on top of a charge. Invoices already made keep their tax."
          submitLabel="Save tax rate"
          schema={
            rate
              ? formSchema(
                  { ...shape, active: z.boolean(), version: z.number() },
                  updateTaxRateSchema,
                )
              : formSchema(shape, createTaxRateSchema)
          }
          fields={[
            { name: 'code', label: 'Code' },
            { name: 'name', label: 'Name on the invoice' },
            { name: 'percent', label: 'Rate (%)', type: 'number' },
            ...(rate
              ? [{ name: 'active', label: 'In use', type: 'boolean' as const, options: yesNo }]
              : []),
          ]}
          defaults={rate ? { ...defaults, active: rate.active, version: rate.version } : defaults}
          onSubmit={(body) =>
            save(
              rate ? 'PUT' : 'POST',
              rate ? `/finance/tax-rates/${rate.id}` : '/finance/tax-rates',
              body,
              'Tax rate saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function BillingRules() {
  const { can } = useUser();
  const own = useOwnFacility();
  const save = useSave();
  const settings = useRecords<Settings>('finance/settings');
  const rates = useRecords<TaxRateEntry[]>('finance/tax-rates');
  const [open, setOpen] = useState(false);
  if (!settings.data || !rates.data) return null;
  const { invoiceApproval, roomTaxRateId } = settings.data;
  const room = rates.data.find((r) => r.id === roomTaxRateId);
  // An organization's rule: not offered to someone who works for one facility only.
  const manages = can('facilities.manage') && !own;
  return (
    <Panel title="Billing rules">
      <div className="grid gap-2 text-sm">
        <p>Second-person approval before issue: {invoiceApproval ? 'On' : 'Off'}</p>
        <p>Tax on room charges: {room ? `${room.name} ${room.percent}%` : 'None'}</p>
        {manages && (
          <Button variant="secondary" className="justify-self-start" onClick={() => setOpen(true)}>
            Change billing rules
          </Button>
        )}
      </div>
      {open && (
        <EntityDialog
          title="Change billing rules"
          submitLabel="Save rules"
          schema={formSchema(
            { invoiceApproval: z.boolean(), roomTaxRateId: z.string().nullable() },
            financeSettingsSchema,
          )}
          fields={[
            {
              name: 'invoiceApproval',
              label: 'Require approval by a second person',
              type: 'boolean',
              options: yesNo,
            },
            {
              name: 'roomTaxRateId',
              label: 'Tax on room charges',
              type: 'select',
              placeholder: 'None',
              options: rates.data
                .filter((r) => r.active)
                .map((r) => ({ value: r.id, label: `${r.name} ${r.percent}%` })),
            },
          ]}
          defaults={{ invoiceApproval, roomTaxRateId }}
          onSubmit={(body) => save('PUT', '/finance/settings', body, 'Billing rules saved.')}
          onClose={() => setOpen(false)}
        />
      )}
    </Panel>
  );
}
