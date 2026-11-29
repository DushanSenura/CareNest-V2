'use client';

import type { InventoryReport } from '@carenest/types';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';
import { formatDay } from '@/features/residents/shared';

export default function Page() {
  return (
    <RequireAccess anyOf={['inventory.read']}>
      <DateRangeReport<InventoryReport>
        title="Inventory reports"
        description="Stock value at recorded cost, movements in the period and stock near expiry."
        endpoint="/inventory/report"
        queryKey="inventory"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Value by category">
              <p className="mb-2 text-sm font-medium">Total {data.value}</p>
              <ul aria-label="Value by category" className="divide-y text-sm">
                {data.byCategory.map((row) => (
                  <li key={row.category} className="flex justify-between gap-2 py-2">
                    <span>{row.category}</span>
                    <span className="font-medium">{row.value}</span>
                  </li>
                ))}
                {data.byCategory.length === 0 && <li className="py-2">No stock held.</li>}
              </ul>
            </Panel>
            <Panel title="Movements">
              <ul aria-label="Movements by kind" className="divide-y text-sm">
                {data.movements.map((row) => (
                  <li key={row.kind} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{humanise(row.kind)}</span>
                    <span>
                      {row.count} movements · value {row.value}
                    </span>
                  </li>
                ))}
                {data.movements.length === 0 && <li className="py-2">None in this period.</li>}
              </ul>
            </Panel>
            <Panel title="Expiring within 60 days" className="lg:col-span-2">
              <ul aria-label="Expiring stock" className="divide-y text-sm">
                {data.expiring.map((row, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{row.item}</span>
                    <span>
                      {row.quantity} at {row.location} · {formatDay(row.expiresOn)}
                    </span>
                  </li>
                ))}
                {data.expiring.length === 0 && <li className="py-2">Nothing near expiry.</li>}
              </ul>
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
