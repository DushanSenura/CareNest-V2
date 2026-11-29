'use client';

import type { PayrollRuleEntry, PayrollRunSummary } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import {
  createPayrollRunSchema,
  PAYROLL_RULE_BASES,
  PAYROLL_RULE_KINDS,
  PAYROLL_RULE_METHODS,
  payrollRuleSchema,
} from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices, formatDay, today } from '@/features/residents/shared';
import { getData, send } from '@/lib/api';
import { humanise } from '@/lib/format';

/** Last month's first and last day, the usual period to pay. */
function lastMonth() {
  const [year, month] = today().split('-').map(Number) as [number, number];
  const from = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
  return { periodFrom: from, periodTo: to };
}

function NewRun({ onClose }: { onClose: () => void }) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [period] = useState(lastMonth);
  return (
    <EntityDialog
      title="New pay run"
      description="Covers one whole calendar month. Salaries, attendance, unpaid leave and approved rules are read now."
      submitLabel="Prepare run"
      schema={createPayrollRunSchema}
      fields={[
        { name: 'label', label: 'Name of the run' },
        { name: 'periodFrom', label: 'First day', type: 'date' },
        { name: 'periodTo', label: 'Last day', type: 'date' },
        { name: 'currency', label: 'Currency code' },
      ]}
      defaults={{
        label: `Pay for ${period.periodFrom.slice(0, 7)}`,
        ...period,
        currency: 'LKR',
      }}
      onSubmit={async (body) => {
        const created = await send<{ id: string }>('POST', '/payroll/runs', body);
        toast.success('Pay run prepared.');
        await queryClient.invalidateQueries({ queryKey: ['payroll/runs'] });
        router.push(`${href('payroll')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}

/** Bands are typed one per line, such as "100000 = 6" and "above = 12". */
const parseBands = (value: string) =>
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [limit = '', rate = ''] = line.split('=').map((part) => part.trim());
      return { upTo: limit.toLowerCase() === 'above' ? null : limit, rate };
    });

const ruleForm = z
  .object({
    name: z.string(),
    kind: z.string(),
    method: z.string(),
    base: z.string(),
    rate: z.string(),
    amount: z.string(),
    bands: z.string(),
    effectiveFrom: z.string(),
    basis: z.string(),
  })
  .transform(({ bands, ...values }) => ({
    ...values,
    rate: values.method === 'PERCENT' ? values.rate : '',
    amount: values.method === 'FIXED' ? values.amount : '',
    brackets: values.method === 'BRACKETS' ? parseBands(bands) : null,
  }))
  .superRefine((values, context) => {
    for (const issue of payrollRuleSchema.safeParse(values).error?.issues ?? []) {
      const path = String(issue.path[0]);
      context.addIssue({
        code: 'custom',
        path: [path === 'brackets' ? 'bands' : path],
        message: issue.message,
      });
    }
  });

function Rules() {
  const { can } = useUser();
  const save = useSave();
  const [proposing, setProposing] = useState(false);
  const [deciding, setDeciding] = useState<{
    rule: PayrollRuleEntry;
    action: 'approval' | 'retirement';
  } | null>(null);
  const rules = useQuery({
    queryKey: ['payroll', 'rules'],
    queryFn: ({ signal }) => getData<PayrollRuleEntry[]>('/payroll/rules', signal),
  });
  const describe = (rule: PayrollRuleEntry) =>
    rule.method === 'PERCENT'
      ? `${Number(rule.rate)}% of ${rule.base.toLowerCase()} pay`
      : rule.method === 'FIXED'
        ? `fixed ${rule.amount}`
        : `bands on ${rule.base.toLowerCase()} pay: ${rule.brackets
            ?.map((b) => `${b.upTo ?? 'above'} at ${b.rate}%`)
            .join(', ')}`;
  return (
    <Panel
      title="Tax and contribution rules"
      action={
        can('payroll.prepare') && (
          <Button size="sm" onClick={() => setProposing(true)}>
            <Plus aria-hidden />
            Propose rule
          </Button>
        )
      }
    >
      <div className="grid gap-3">
        <Alert>
          CareNest supplies no statutory rates. Enter each rule from an authoritative source and
          have it checked before approval.
        </Alert>
        <Loaded query={rules}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState
                title="No rules yet"
                description="Pay runs apply no tax or contributions until a rule is approved."
              />
            ) : (
              <ul aria-label="Payroll rules" className="divide-y text-sm">
                {items.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {rule.name} · {humanise(rule.kind)}
                      </p>
                      <p>{describe(rule)}</p>
                      <p className="text-muted-foreground">
                        From {formatDay(rule.effectiveFrom)} · {rule.basis} · proposed by{' '}
                        {rule.proposedBy}
                        {rule.approvedBy && ` · approved by ${rule.approvedBy}`}
                      </p>
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      <State value={rule.status} />
                      {can('payroll.approve') && rule.status === 'PROPOSED' && !rule.mine && (
                        <Button
                          size="sm"
                          aria-label={`Approve rule: ${rule.name}`}
                          onClick={() => setDeciding({ rule, action: 'approval' })}
                        >
                          Approve
                        </Button>
                      )}
                      {can('payroll.approve') && rule.status !== 'RETIRED' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Retire rule: ${rule.name}`}
                          onClick={() => setDeciding({ rule, action: 'retirement' })}
                        >
                          Retire
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </div>
      {proposing && (
        <EntityDialog
          title="Propose a rule"
          description="It applies only after someone else approves it."
          submitLabel="Propose rule"
          schema={ruleForm}
          fields={[
            { name: 'name', label: 'Rule name' },
            { name: 'kind', label: 'Kind', type: 'select', options: choices(PAYROLL_RULE_KINDS) },
            {
              name: 'method',
              label: 'Method',
              type: 'select',
              options: choices(PAYROLL_RULE_METHODS),
            },
            {
              name: 'base',
              label: 'Calculated on',
              type: 'select',
              options: choices(PAYROLL_RULE_BASES),
            },
            { name: 'rate', label: 'Percentage', hidden: (v) => v.method !== 'PERCENT' },
            { name: 'amount', label: 'Fixed amount', hidden: (v) => v.method !== 'FIXED' },
            {
              name: 'bands',
              label: 'Bands',
              type: 'textarea',
              hint: 'One per line, rising: upper limit = percentage. End with: above = percentage',
              hidden: (v) => v.method !== 'BRACKETS',
            },
            { name: 'effectiveFrom', label: 'Effective from', type: 'date' },
            { name: 'basis', label: 'Source of these figures', type: 'textarea' },
          ]}
          defaults={{
            name: '',
            kind: 'EMPLOYEE_DEDUCTION',
            method: 'PERCENT',
            base: 'BASIC',
            rate: '',
            amount: '',
            bands: '',
            effectiveFrom: today(),
            basis: '',
          }}
          onSubmit={(body) => save('POST', '/payroll/rules', body, 'Rule proposed.')}
          onClose={() => setProposing(false)}
        />
      )}
      {deciding && (
        <ConfirmDialog
          title={deciding.action === 'approval' ? 'Approve this rule?' : 'Retire this rule?'}
          description={`${deciding.rule.name}: ${describe(deciding.rule)}. ${deciding.rule.basis}`}
          action={deciding.action === 'approval' ? 'Approve rule' : 'Retire rule'}
          onConfirm={() =>
            save(
              'POST',
              `/payroll/rules/${deciding.rule.id}/${deciding.action}`,
              undefined,
              'Rule updated.',
            )
          }
          onClose={() => setDeciding(null)}
        />
      )}
    </Panel>
  );
}

function Payroll() {
  const { can, href } = useUser();
  const [creating, setCreating] = useState(false);
  return (
    <div className="grid gap-6">
      <ResourceList<PayrollRunSummary>
        title="Payroll"
        path="payroll/runs"
        searchLabel="Search pay runs"
        create={
          can('payroll.prepare')
            ? { label: 'New pay run', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(run) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('payroll')}/${run.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {run.label}
              </Link>
              <p className="text-muted-foreground">
                {formatDay(run.periodFrom)} to {formatDay(run.periodTo)} · {run.employees}{' '}
                employee(s) · net {run.currency} {run.net} · {run.preparedBy}
              </p>
            </div>
            <State value={run.status === 'PAID' ? 'OK' : run.status} label={humanise(run.status)} />
          </div>
        )}
      />
      <Rules />
      {creating && <NewRun onClose={() => setCreating(false)} />}
    </div>
  );
}

export default function PayrollPage() {
  return (
    <RequireAccess anyOf={['payroll.read']}>
      <Payroll />
    </RequireAccess>
  );
}
