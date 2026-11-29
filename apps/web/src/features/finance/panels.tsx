'use client';

import type { FinanceSummary, InventorySummary, MaintenanceSummary } from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import Link from 'next/link';
import { Figures } from '@/components/dashboard/figures';
import { useRecords } from '@/components/forms/record-list';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { cash, figure } from './shared';

const known = (items: [string, number | null][]) =>
  items.filter((item): item is [string, number] => item[1] !== null);

/** The home page of finance roles. */
export function FinancePanels() {
  const { href } = useUser();
  const summary = useRecords<FinanceSummary>('finance/summary');
  return (
    <Loaded query={summary}>
      {({ month, currencies, counts, recentPayments }) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {currencies.length === 0 && (
            <Panel title="Finance">
              <EmptyState title="No money recorded yet" />
            </Panel>
          )}
          {currencies.map((row) => (
            <Panel
              key={row.currency}
              title={`Finance in ${row.currency}, ${month}`}
              action={<PanelLink href={href('finance-reports')}>Reports</PanelLink>}
            >
              <Facts
                items={[
                  ['Revenue this month', figure(row.revenue)],
                  ['Outstanding', figure(row.outstanding)],
                  ['Overdue', figure(row.overdue)],
                  ...(row.expenses !== null
                    ? ([
                        ['Expenses and payroll this month', figure(row.expenses)],
                        ['Cash in', figure(row.cashIn!)],
                        ['Cash out', figure(row.cashOut!)],
                      ] as [string, string][])
                    : []),
                  ...(row.payrollLiability !== null
                    ? ([['Approved payroll not yet paid', figure(row.payrollLiability)]] as [
                        string,
                        string,
                      ][])
                    : []),
                ]}
              />
            </Panel>
          ))}
          <Panel
            title="Waiting for attention"
            action={<PanelLink href={href('invoices')}>Invoices</PanelLink>}
          >
            <Figures
              items={known([
                ['Invoices owing', counts.outstandingInvoices],
                ['Overdue', counts.overdueInvoices],
                ['Draft invoices', counts.draftInvoices],
                ['Adjustments to approve', counts.adjustmentsToApprove],
                ['Refunds to approve', counts.refundsToApprove],
                ['Expenses to approve', counts.expensesToApprove],
                ['Supplier invoices to approve', counts.payablesToApprove],
                ['Pay runs to approve', counts.payrollToApprove],
              ])}
            />
          </Panel>
          <Panel
            title="Recent payments"
            action={<PanelLink href={href('payments')}>All payments</PanelLink>}
          >
            {recentPayments.length === 0 ? (
              <EmptyState title="No payments yet" />
            ) : (
              <ul aria-label="Recent payments" className="divide-y text-sm">
                {recentPayments.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`${href('payments')}/${row.id}`}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                    >
                      {row.receiptNumber}
                    </Link>
                    <span>{cash(row.currency, row.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </Loaded>
  );
}

export function InventoryPanel() {
  const { href } = useUser();
  const summary = useRecords<InventorySummary>('inventory/summary');
  return (
    <Panel title="Inventory" action={<PanelLink href={href('inventory-stock')}>Stock</PanelLink>}>
      <Loaded query={summary}>
        {(data) => (
          <div className="grid gap-2">
            <Figures
              items={[
                ['Items', data.items],
                ['Low stock', data.lowStock],
                ['Out of stock', data.outOfStock],
                ['Expiring in 60 days', data.expiringSoon],
                ['Orders due in', data.incomingOrders],
                ['Requests waiting', data.pendingRequests],
              ]}
            />
            <p className="text-sm text-muted-foreground">
              Stock value at recorded cost: {figure(data.value)}
            </p>
          </div>
        )}
      </Loaded>
    </Panel>
  );
}

export function MaintenancePanel() {
  const { href } = useUser();
  const summary = useRecords<MaintenanceSummary>('maintenance/summary');
  return (
    <Panel
      title="Maintenance"
      action={<PanelLink href={href('work-orders')}>Work orders</PanelLink>}
    >
      <Loaded query={summary}>
        {(data) => (
          <Figures
            items={known([
              ['Open requests', data.openRequests],
              ['Urgent', data.urgent],
              ['Open work', data.openOrders],
              ['Overdue', data.overdue],
              ['Assigned to you', data.assignedToMe],
              ['To verify', data.awaitingVerification],
              ['Routines due', data.schedulesDue],
              ['Assets out of order', data.assetsOutOfOrder],
              ['Warranties ending', data.warrantiesEnding],
            ])}
          />
        )}
      </Loaded>
    </Panel>
  );
}
