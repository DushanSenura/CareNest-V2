'use client';

import type { PayrollLineEntry, PayrollRunDetail } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import { payrollLineSchema, payrollPaymentSchema, payrollReturnSchema } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';

type Editing = 'submit' | 'approve' | 'return' | 'pay' | 'cancel' | PayrollLineEntry;

/** Adjustments are typed one per line: "Name = amount = reason". */
const parseAdjustments = (value: string, kind: 'EARNING' | 'DEDUCTION') =>
  value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label = '', amount = '', ...reason] = line.split('=').map((part) => part.trim());
      return { kind, label, amount, reason: reason.join(' = ') };
    });

const lineForm = z
  .object({
    overtimeHours: z.string(),
    earnings: z.string(),
    deductions: z.string(),
    version: z.number(),
  })
  .transform(({ earnings, deductions, ...values }) => ({
    ...values,
    adjustments: [
      ...parseAdjustments(earnings, 'EARNING'),
      ...parseAdjustments(deductions, 'DEDUCTION'),
    ],
  }))
  .superRefine((values, context) => {
    for (const issue of payrollLineSchema.safeParse(values).error?.issues ?? []) {
      const adjustment = issue.path[0] === 'adjustments';
      context.addIssue({
        code: 'custom',
        path: [adjustment ? 'earnings' : String(issue.path[0])],
        message: adjustment ? 'Write each line as "Name = amount = reason"' : issue.message,
      });
    }
  });

const asLines = (line: PayrollLineEntry, kind: 'EARNING' | 'DEDUCTION') =>
  line.adjustments
    .filter((a) => a.kind === kind)
    .map((a) => `${a.label} = ${a.amount} = ${a.reason}`)
    .join('\n');

function Run({ run }: { run: PayrollRunDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const base = `/payroll/runs/${run.id}`;
  const { version } = run;
  const recalculate = useMutation({
    mutationFn: () => save('POST', `${base}/calculation`, { version }, 'Recalculated.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const file = await send<{ fileName: string; csv: string }>('POST', `${base}/export`);
      downloadText(file.fileName, file.csv, 'text/csv;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const money = (value: string) => `${run.currency} ${value}`;
  const confirm = (path: string, message: string) => () =>
    save('POST', `${base}/${path}`, { version }, message);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle
          title={run.label}
          description={`${formatDay(run.periodFrom)} to ${formatDay(run.periodTo)}`}
        />
        <State value={run.status === 'PAID' ? 'OK' : run.status} label={humanise(run.status)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {run.can.edit && (
          <Button
            variant="secondary"
            loading={recalculate.isPending}
            onClick={() => recalculate.mutate()}
          >
            Recalculate
          </Button>
        )}
        {run.can.submit && (
          <Button onClick={() => setEditing('submit')}>Submit for approval</Button>
        )}
        {run.can.approve && <Button onClick={() => setEditing('approve')}>Approve</Button>}
        {run.status === 'SUBMITTED' && can('payroll.approve') && (
          <Button variant="secondary" onClick={() => setEditing('return')}>
            Return for changes
          </Button>
        )}
        {run.can.pay && <Button onClick={() => setEditing('pay')}>Authorize payment</Button>}
        {run.can.cancel && (
          <Button variant="ghost" onClick={() => setEditing('cancel')}>
            Cancel run
          </Button>
        )}
        {can('reports.export') && (
          <Button
            variant="secondary"
            loading={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <Download aria-hidden />
            Export CSV
          </Button>
        )}
      </div>
      {run.note && run.status === 'DRAFT' && <Alert>Returned: {run.note}</Alert>}
      {run.missing.length > 0 && (
        <Alert>
          Left out, with no pay details in {run.currency}:{' '}
          {run.missing.map((person) => person.name).join(', ')}.
        </Alert>
      )}
      <Panel title="Totals">
        <Facts
          items={[
            ['Gross pay', money(run.gross)],
            ['Deductions', money(run.deductions)],
            ['Net pay', money(run.net)],
            ['Employer contributions', money(run.employerContributions)],
            ['Prepared by', run.preparedBy],
            [
              'Approved by',
              run.approved && `${run.approved.by}, ${formatDateTime(run.approved.at)}`,
            ],
            [
              'Payment authorized by',
              run.paid &&
                `${run.paid.by}, ${formatDateTime(run.paid.at)}, ref ${run.paid.reference}`,
            ],
          ]}
        />
        <p className="mt-3 text-xs text-muted-foreground">
          Authorizing payment records the decision. CareNest does not move money.
        </p>
      </Panel>
      <Panel title="Pay lines">
        {run.lines.length === 0 ? (
          <EmptyState title="Nobody to pay in this period" />
        ) : (
          <ul aria-label="Pay lines" className="divide-y text-sm">
            {run.lines.map((line) => (
              <li key={line.id} className="grid gap-1.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {line.employee.name} · {line.number}
                  </p>
                  <p>
                    Gross {money(line.gross)} · net <strong>{money(line.net)}</strong>
                  </p>
                </div>
                {line.warnings.map((warning) => (
                  <p key={warning} className="font-medium text-danger">
                    {warning}
                  </p>
                ))}
                <details>
                  <summary className="min-h-11 cursor-pointer py-2">
                    How this was calculated
                  </summary>
                  <ul className="grid gap-1 text-muted-foreground">
                    {line.steps.map((step, index) => (
                      <li key={`${step.label}:${index}`}>
                        {step.label} ({humanise(step.kind).toLowerCase()}): {step.amount} ·{' '}
                        {step.detail}
                      </li>
                    ))}
                  </ul>
                </details>
                <div className="flex flex-wrap gap-2">
                  {run.can.edit && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Adjust pay: ${line.employee.name}`}
                      onClick={() => setEditing(line)}
                    >
                      Overtime and adjustments
                    </Button>
                  )}
                  {(run.status === 'APPROVED' || run.status === 'PAID') && (
                    <Link
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                      href={`${href('payslips')}/${line.id}`}
                    >
                      Payslip for {line.employee.name}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {editing === 'submit' && (
        <ConfirmDialog
          title="Submit this run?"
          description={`${run.lines.length} employee(s), net ${money(run.net)}. Figures are fixed once submitted.`}
          action="Submit"
          onConfirm={confirm('submission', 'Submitted.')}
          onClose={close}
        />
      )}
      {editing === 'approve' && (
        <ConfirmDialog
          title="Approve this run?"
          description={`${run.lines.length} employee(s), net ${money(run.net)}.`}
          action="Approve run"
          onConfirm={confirm('approval', 'Approved.')}
          onClose={close}
        />
      )}
      {editing === 'cancel' && (
        <ConfirmDialog
          title="Cancel this run?"
          description="It is kept as cancelled, and the period can be prepared again."
          action="Cancel the run"
          onConfirm={confirm('cancellation', 'Run cancelled.')}
          onClose={close}
        />
      )}
      {editing === 'return' && (
        <EntityDialog
          title="Return for changes"
          submitLabel="Return run"
          schema={payrollReturnSchema}
          fields={[{ name: 'note', label: 'What needs changing', type: 'textarea' }]}
          defaults={{ note: '', version }}
          onSubmit={(body) => save('POST', `${base}/return`, body, 'Returned.')}
          onClose={close}
        />
      )}
      {editing === 'pay' && (
        <EntityDialog
          title="Authorize payment"
          description={`Net ${money(run.net)}. This records the authorization; make the payment through your bank.`}
          submitLabel="Record authorization"
          schema={payrollPaymentSchema}
          fields={[{ name: 'paymentReference', label: 'Payment reference' }]}
          defaults={{ paymentReference: '', version }}
          onSubmit={(body) => save('POST', `${base}/payment`, body, 'Payment recorded.')}
          onClose={close}
        />
      )}
      {editing && typeof editing === 'object' && (
        <EntityDialog
          title={`Adjust pay: ${editing.employee.name}`}
          submitLabel="Save and recalculate"
          schema={lineForm}
          fields={[
            { name: 'overtimeHours', label: 'Overtime hours' },
            {
              name: 'earnings',
              label: 'Bonuses and other earnings',
              type: 'textarea',
              hint: 'One per line: Name = amount = reason',
            },
            {
              name: 'deductions',
              label: 'Other deductions',
              type: 'textarea',
              hint: 'One per line: Name = amount = reason',
            },
          ]}
          defaults={{
            overtimeHours: editing.overtimeHours,
            earnings: asLines(editing, 'EARNING'),
            deductions: asLines(editing, 'DEDUCTION'),
            version,
          }}
          onSubmit={(body) => save('PUT', `/payroll/lines/${editing.id}`, body, 'Pay line saved.')}
          onClose={close}
        />
      )}
    </>
  );
}

function RunView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const run = useQuery({
    queryKey: ['payroll', 'run', id],
    queryFn: ({ signal }) => getData<PayrollRunDetail>(`/payroll/runs/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('payroll')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All pay runs
      </Link>
      <Loaded query={run}>{(data) => <Run run={data} />}</Loaded>
    </div>
  );
}

export default function PayrollRunPage() {
  return (
    <RequireAccess anyOf={['payroll.read']}>
      <RunView />
    </RequireAccess>
  );
}
