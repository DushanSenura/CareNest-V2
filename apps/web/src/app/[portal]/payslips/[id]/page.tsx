'use client';

import type { Payslip, PayStep } from '@carenest/types';
import { Button, Card } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useParams } from 'next/navigation';
import { RequireAccess } from '@/features/auth/require-access';
import { Loaded, PageTitle } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const SECTIONS: [PayStep['kind'], string][] = [
  ['EARNING', 'Earnings'],
  ['DEDUCTION', 'Deductions'],
  ['EMPLOYER', 'Paid by the employer'],
];

function Slip({ slip }: { slip: Payslip }) {
  const money = (value: string) => `${slip.run.currency} ${value}`;
  return (
    <Card className="grid gap-4 p-4 sm:p-6">
      <div>
        <p className="text-lg font-semibold">{slip.organization}</p>
        <p className="text-sm text-muted-foreground">{slip.run.label}</p>
      </div>
      <Facts
        items={[
          ['Employee', `${slip.employee.name} · ${slip.number}`],
          ['Job title', slip.jobTitle],
          ['Period', `${formatDay(slip.run.periodFrom)} to ${formatDay(slip.run.periodTo)}`],
          [
            'Status',
            slip.paidAt
              ? `Payment authorized ${formatDateTime(slip.paidAt)}`
              : humanise(slip.status),
          ],
        ]}
      />
      {SECTIONS.map(([kind, title]) => {
        const steps = slip.steps.filter((step) => step.kind === kind);
        if (steps.length === 0) return null;
        return (
          <section key={kind}>
            <h2 className="mb-1 font-semibold">{title}</h2>
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <tbody>
                {steps.map((step, index) => (
                  <tr key={`${step.label}:${index}`} className="border-t">
                    <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                      {step.label}
                      <span className="block text-xs text-muted-foreground">{step.detail}</span>
                    </th>
                    <td className="py-1.5 text-right whitespace-nowrap tabular-nums">
                      {step.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      <dl className="grid gap-1 border-t pt-3 text-sm">
        {[
          ['Gross pay', slip.gross],
          ['Total deductions', slip.deductions],
          ['Net pay', slip.net],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="font-medium">{label}</dt>
            <dd className="font-semibold tabular-nums">{money(value!)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function PayslipView() {
  const { id } = useParams<{ id: string }>();
  const slip = useQuery({
    queryKey: ['me', 'payslip', id],
    queryFn: ({ signal }) => getData<Payslip>(`/me/payslips/${id}`, signal),
  });
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <PageTitle title="Payslip" />
        <Button variant="secondary" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print
        </Button>
      </div>
      <Loaded query={slip}>{(data) => <Slip slip={data} />}</Loaded>
    </div>
  );
}

export default function PayslipPage() {
  return (
    <RequireAccess anyOf={['shifts.read_own', 'payroll.read']}>
      <PayslipView />
    </RequireAccess>
  );
}
