'use client';

import type { ProcurementReport } from '@carenest/types';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { Figures } from '@/components/dashboard/figures';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';

const none = <p className="text-sm text-muted-foreground">Nothing in this period.</p>;

export default function Page() {
  return (
    <RequireAccess anyOf={['procurement.manage', 'procurement.approve', 'expenses.manage']}>
      <DateRangeReport<ProcurementReport>
        title="Procurement reports"
        description="Purchasing and supplier invoices for the period."
        endpoint="/procurement/report"
        queryKey="procurement"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Deliveries and returns">
              <Figures
                items={[
                  ['Deliveries received', data.deliveries],
                  ['Returns to suppliers', data.returns],
                ]}
              />
            </Panel>
            <Panel title="Purchase requests">
              {data.requests.length === 0 ? (
                none
              ) : (
                <Figures items={data.requests.map((row) => [humanise(row.status), row.count])} />
              )}
            </Panel>
            <Panel title="Purchase orders">
              {data.orders.length === 0 ? (
                none
              ) : (
                <Figures items={data.orders.map((row) => [humanise(row.status), row.count])} />
              )}
            </Panel>
            <Panel title="Ordered by supplier">
              {data.bySupplier.length === 0 ? (
                none
              ) : (
                <ul aria-label="Ordered by supplier" className="divide-y text-sm">
                  {data.bySupplier.map((row) => (
                    <li key={`${row.supplier}-${row.currency}`} className="py-2">
                      {row.supplier}: {row.currency} {row.value} ({row.orders} orders)
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Purchase expenses">
              {data.expenses.length === 0 ? (
                none
              ) : (
                <ul aria-label="Purchase expenses" className="divide-y text-sm">
                  {data.expenses.map((row) => (
                    <li key={row.currency} className="py-2">
                      {row.currency}: {row.invoiced} invoiced, {row.paid} paid
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
