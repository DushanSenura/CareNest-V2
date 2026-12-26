'use client';

import type { FinanceReport } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { useUser } from '@/features/auth/session';
import { Panel } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { errorMessage, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { humanise } from '@/lib/format';
import { cash, figure } from './shared';

const EXPORTS = [
  ['', 'Export invoices and payments'],
  ['residents', 'Export by resident'],
  ['places', 'Export by facility and branch'],
  ['expenses', 'Export expenses'],
] as const;

function Export({ from, to }: { from: string; to: string }) {
  const run = useMutation({
    mutationFn: async (view: string) => {
      const file = await send<{ fileName: string; csv: string }>(
        'POST',
        `/finance/report/export${view ? `?view=${view}` : ''}`,
        { from, to },
      );
      downloadText(file.fileName, file.csv, 'text/csv;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <>
      {EXPORTS.map(([view, label]) => (
        <Button
          key={view}
          variant="secondary"
          loading={run.isPending && run.variables === view}
          onClick={() => run.mutate(view)}
        >
          <Download aria-hidden />
          {label}
        </Button>
      ))}
      <Button variant="secondary" onClick={() => window.print()}>
        Print
      </Button>
    </>
  );
}

function Rows({ label, rows }: { label: string; rows: { name: string; value: string }[] }) {
  return (
    <Panel title={label}>
      {rows.length === 0 ? (
        <EmptyState title="Nothing in this period" />
      ) : (
        <ul aria-label={label} className="divide-y text-sm">
          {rows.map((row, index) => (
            <li key={`${row.name}${index}`} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{row.name}</span>
              <span className="font-medium">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function FinanceReportPage() {
  const { can } = useUser();
  return (
    <DateRangeReport<FinanceReport>
      title="Financial reports"
      description="Each currency is reported separately. Ageing is as of today."
      endpoint="/finance/report"
      queryKey="finance"
      maxDays={366}
      actions={(range) => can('reports.export') && <Export {...range} />}
    >
      {(data) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {data.currencies.length === 0 && (
            <Panel title="Summary">
              <EmptyState title="No money recorded in this period" />
            </Panel>
          )}
          {data.currencies.map((row) => (
            <Panel key={row.currency} title={`Summary in ${row.currency}`}>
              <Facts
                items={[
                  ['Billed', figure(row.billed)],
                  ['Collected', figure(row.collected)],
                  ['Revenue', figure(row.revenue)],
                  ['Written off', figure(row.badDebt)],
                  ...(row.expenses !== null
                    ? ([
                        ['Expenses', figure(row.expenses)],
                        ['Payroll', figure(row.payroll!)],
                        ['Paid to suppliers', figure(row.supplierPayments!)],
                        ['Cash in', figure(row.cashIn!)],
                        ['Cash out', figure(row.cashOut!)],
                      ] as [string, string][])
                    : []),
                  ['Owing, not yet due', figure(row.aging.current)],
                  ['Overdue up to 30 days', figure(row.aging.days30)],
                  ['Overdue 31 to 60 days', figure(row.aging.days60)],
                  ['Overdue longer', figure(row.aging.older)],
                ]}
              />
            </Panel>
          ))}
          <Rows
            label="Billed by kind of charge"
            rows={data.byCategory.map((row) => ({
              name: humanise(row.category),
              value: cash(row.currency, row.amount),
            }))}
          />
          <Rows
            label="Received by method"
            rows={data.byMethod.map((row) => ({
              name: humanise(row.method),
              value: cash(row.currency, row.amount),
            }))}
          />
          <Rows
            label="Expenses by category"
            rows={data.byExpenseCategory.map((row) => ({
              name: humanise(row.category),
              value: cash(row.currency, row.amount),
            }))}
          />
          <Rows
            label="By facility and branch"
            rows={data.byPlace.map((row) => ({
              name: `${row.facility}${row.branch ? ` · ${row.branch}` : ''}`,
              value: `billed ${cash(row.currency, row.billed)} · collected ${figure(row.collected)} · owing ${figure(row.outstanding)}`,
            }))}
          />
          <Rows
            label="By resident"
            rows={data.byResident.map((row) => ({
              name: `${row.resident} · ${row.reference}`,
              value: `billed ${cash(row.currency, row.billed)} · collected ${figure(row.collected)} · owing ${figure(row.outstanding)} · overdue ${figure(row.overdue)}`,
            }))}
          />
          {data.months.length > 0 && (
            <Panel title="Cash flow by month" className="lg:col-span-2">
              <ul aria-label="Cash flow by month" className="divide-y text-sm">
                {data.months.map((row) => (
                  <li key={`${row.month}${row.currency}`} className="py-2">
                    <p className="font-medium">
                      {row.month} · {row.currency}
                    </p>
                    <p>
                      Revenue {figure(row.revenue)} · expenses {figure(row.expenses)} · cash in{' '}
                      {figure(row.cashIn)} · cash out {figure(row.cashOut)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </DateRangeReport>
  );
}
