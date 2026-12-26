/** Financial summaries and reports, each currency kept apart. */
import { Injectable } from '@nestjs/common';
import type { FinanceReport, FinanceSummary } from '@carenest/types';
import type { FinanceRange } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { LedgerAccount } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { fromDate, toDate } from '../residents/records.js';
import { FinanceAccess } from './access.js';
import { type Amount, money, sum } from './ledger.js';
import { paymentInclude, presentPayment } from './payments.service.js';

interface CashLine {
  amount: Amount;
  account: LedgerAccount;
  journal: { currency: string; occurredOn: Date; kind: string };
}

const unique = (values: string[]) => [...new Set(values)].sort();

@Injectable()
export class FinanceReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FinanceAccess,
  ) {}

  private ledger(actor: Principal, from: string, to: string): Promise<CashLine[]> {
    return this.prisma.journalLine.findMany({
      where: {
        journal: {
          ...this.access.place(actor),
          occurredOn: { gte: toDate(from), lte: toDate(to) },
        },
      },
      select: {
        amount: true,
        account: true,
        journal: { select: { currency: true, occurredOn: true, kind: true } },
      },
    });
  }

  private figures(lines: CashLine[]) {
    const of = (account: LedgerAccount) =>
      sum(lines.filter((line) => line.account === account).map((line) => line.amount));
    const cash = lines.filter((line) => line.account === 'CASH').map((line) => line.amount);
    return {
      // Income is a credit, shown here as a positive figure.
      revenue: of('REVENUE').neg(),
      badDebt: of('BAD_DEBT'),
      expenses: of('EXPENSE'),
      payroll: of('PAYROLL_EXPENSE'),
      cashIn: sum(cash.filter((amount) => amount.gt(0))),
      cashOut: sum(cash.filter((amount) => amount.lt(0))).neg(),
    };
  }

  private async outstanding(actor: Principal) {
    return this.prisma.invoice.findMany({
      where: { ...this.access.billing(actor), status: 'ISSUED', balance: { gt: 0 } },
      select: { currency: true, balance: true, dueOn: true, residentId: true, facilityId: true },
    });
  }

  /** What was billed, collected and is still owed, by resident and by facility and branch. */
  private async breakdowns(
    today: string,
    invoices: { currency: string; residentId: string; facilityId: string; total: Amount }[],
    payments: { currency: string; residentId: string; facilityId: string; amount: Amount }[],
    open: {
      currency: string;
      residentId: string;
      facilityId: string;
      balance: Amount;
      dueOn: Date | null;
    }[],
  ) {
    const all = [...invoices, ...payments, ...open];
    const residents = await this.prisma.resident.findMany({
      where: { id: { in: unique(all.map((row) => row.residentId)) } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        reference: true,
        branch: { select: { name: true } },
      },
    });
    const facilities = await this.prisma.facility.findMany({
      where: { id: { in: unique(all.map((row) => row.facilityId)) } },
      select: { id: true, name: true },
    });
    const byId = new Map(residents.map((row) => [row.id, row]));
    const facilityName = new Map(facilities.map((row) => [row.id, row.name]));
    const totals = <K extends (row: { residentId: string; facilityId: string }) => string>(
      key: K,
    ) =>
      unique(all.map((row) => `${row.currency}|${key(row)}`)).map((value) => {
        const mine = <T extends { currency: string; residentId: string; facilityId: string }>(
          rows: T[],
        ) => rows.filter((row) => `${row.currency}|${key(row)}` === value);
        const [currency = '', id = ''] = value.split(/\|(.*)/s);
        const owed = mine(open);
        return {
          currency,
          id,
          billed: money(sum(mine(invoices).map((row) => row.total))),
          collected: money(sum(mine(payments).map((row) => row.amount))),
          outstanding: money(sum(owed.map((row) => row.balance))),
          overdue: money(
            sum(owed.filter((row) => fromDate(row.dueOn!) < today).map((row) => row.balance)),
          ),
        };
      });
    return {
      byResident: totals((row) => row.residentId)
        .map(({ id, ...figures }) => {
          const resident = byId.get(id)!;
          return {
            ...figures,
            resident: `${resident.firstName} ${resident.lastName}`,
            reference: resident.reference,
          };
        })
        .sort((a, b) => a.resident.localeCompare(b.resident)),
      byPlace: totals((row) => `${row.facilityId}|${byId.get(row.residentId)?.branch?.name ?? ''}`)
        .map(({ id, currency, billed, collected, outstanding }) => {
          const [facilityId = '', branch = ''] = id.split('|');
          return {
            currency,
            facility: facilityName.get(facilityId)!,
            branch: branch || null,
            billed,
            collected,
            outstanding,
          };
        })
        .sort((a, b) => a.facility.localeCompare(b.facility)),
    };
  }

  async summary(actor: Principal): Promise<FinanceSummary> {
    const may = (permission: Parameters<typeof actor.permissions.has>[0]) =>
      actor.permissions.has(permission);
    const books = this.access.seesBooks(actor);
    const today = await this.access.today(actor);
    const month = today.slice(0, 7);
    const billing = this.access.billing(actor);
    const [open, billed, lines, runs, payments, drafts, adjustments] = await Promise.all([
      this.outstanding(actor),
      this.prisma.invoice.findMany({
        where: { ...billing, status: 'ISSUED', issuedOn: { gte: toDate(`${month}-01`) } },
        select: { currency: true, total: true },
      }),
      books ? this.ledger(actor, `${month}-01`, today) : [],
      // Payroll covers the organization, so a facility role is not shown it.
      books && !actor.scope.facilityId && may('payroll.read')
        ? this.prisma.payrollRun.findMany({
            where: {
              organizationId: this.access.place(actor).organizationId,
              status: { in: ['APPROVED', 'SUBMITTED'] },
            },
            include: { lines: { select: { net: true } } },
          })
        : [],
      this.prisma.payment.findMany({
        where: { ...billing, status: 'RECORDED' },
        include: paymentInclude,
        orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }],
        take: 5,
      }),
      this.prisma.invoice.count({ where: { ...billing, status: 'DRAFT' } }),
      this.prisma.financialAdjustment.count({ where: { invoice: billing, status: 'PROPOSED' } }),
    ]);
    const place = this.access.place(actor);
    const counts = books
      ? await this.prisma.$transaction([
          this.prisma.refund.count({ where: { payment: billing, status: 'REQUESTED' } }),
          this.prisma.expense.count({ where: { ...place, status: 'RECORDED' } }),
          this.prisma.supplierInvoice.count({ where: { ...place, status: 'RECORDED' } }),
        ])
      : null;
    const currencies = unique([
      ...open.map((row) => row.currency),
      ...billed.map((row) => row.currency),
      ...lines.map((line) => line.journal.currency),
      ...runs.map((run) => run.currency),
    ]);
    const overdue = open.filter((row) => row.dueOn && fromDate(row.dueOn) < today);
    return {
      month,
      currencies: currencies.map((currency) => {
        const mine = this.figures(lines.filter((line) => line.journal.currency === currency));
        const owed = (rows: typeof open) =>
          money(sum(rows.filter((row) => row.currency === currency).map((row) => row.balance)));
        return {
          currency,
          // Without the books, revenue is what was billed this month.
          revenue: money(
            books
              ? mine.revenue
              : sum(billed.filter((row) => row.currency === currency).map((row) => row.total)),
          ),
          expenses: books ? money(mine.expenses.add(mine.payroll)) : null,
          outstanding: owed(open),
          overdue: owed(overdue),
          cashIn: books ? money(mine.cashIn) : null,
          cashOut: books ? money(mine.cashOut) : null,
          payrollLiability:
            books && !actor.scope.facilityId && may('payroll.read')
              ? money(
                  sum(
                    runs
                      .filter((run) => run.currency === currency && run.status === 'APPROVED')
                      .flatMap((run) => run.lines.map((line) => line.net)),
                  ),
                )
              : null,
        };
      }),
      counts: {
        outstandingInvoices: open.length,
        overdueInvoices: overdue.length,
        draftInvoices: drafts,
        adjustmentsToApprove: adjustments,
        refundsToApprove: counts?.[0] ?? null,
        expensesToApprove: counts?.[1] ?? null,
        payablesToApprove: counts?.[2] ?? null,
        payrollToApprove: may('payroll.approve')
          ? runs.filter((run) => run.status === 'SUBMITTED').length
          : null,
      },
      recentPayments: payments.map(presentPayment),
    };
  }

  async report(actor: Principal, range: FinanceRange): Promise<FinanceReport> {
    const books = this.access.seesBooks(actor);
    const billing = this.access.billing(actor);
    const dates = { gte: toDate(range.from), lte: toDate(range.to) };
    const today = await this.access.today(actor);
    const supplierWhere: Prisma.SupplierPaymentWhereInput = {
      invoice: this.access.place(actor),
      paidOn: dates,
    };
    const [invoices, payments, open, lines, supplierPayments] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { ...billing, status: 'ISSUED', issuedOn: dates },
        select: {
          currency: true,
          total: true,
          residentId: true,
          facilityId: true,
          lines: { select: { category: true, amount: true } },
        },
      }),
      this.prisma.payment.findMany({
        where: { ...billing, status: 'RECORDED', receivedOn: dates },
        select: {
          currency: true,
          amount: true,
          method: true,
          residentId: true,
          facilityId: true,
        },
      }),
      this.outstanding(actor),
      books ? this.ledger(actor, range.from, range.to) : [],
      books
        ? this.prisma.supplierPayment.findMany({
            where: supplierWhere,
            select: { amount: true, invoice: { select: { currency: true } } },
          })
        : [],
    ]);
    const currencies = unique([
      ...invoices.map((row) => row.currency),
      ...payments.map((row) => row.currency),
      ...open.map((row) => row.currency),
      ...lines.map((line) => line.journal.currency),
    ]);
    const older = (days: number) => addDays(today, -days);
    const groups = <T>(rows: T[], key: (row: T) => string) =>
      unique(rows.map(key)).map((value) => ({
        value,
        rows: rows.filter((row) => key(row) === value),
      }));
    const spent = books
      ? await this.prisma.expense.findMany({
          where: {
            ...this.access.place(actor),
            status: { in: ['APPROVED', 'PAID'] },
            spentOn: dates,
          },
          select: { currency: true, category: true, amount: true },
        })
      : [];
    return {
      ...range,
      ...(await this.breakdowns(today, invoices, payments, open)),
      byExpenseCategory: groups(spent, (row) => `${row.currency} ${row.category}`).map(
        ({ rows }) => ({
          currency: rows[0]!.currency,
          category: rows[0]!.category,
          amount: money(sum(rows.map((row) => row.amount))),
        }),
      ),
      currencies: currencies.map((currency) => {
        const mine = this.figures(lines.filter((line) => line.journal.currency === currency));
        const owed = open.filter((row) => row.currency === currency);
        const aged = (from: string | null, to: string | null) =>
          money(
            sum(
              owed
                .filter((row) => {
                  const due = fromDate(row.dueOn!);
                  return (from === null || due >= from) && (to === null || due < to);
                })
                .map((row) => row.balance),
            ),
          );
        const billedTotal = sum(
          invoices.filter((row) => row.currency === currency).map((row) => row.total),
        );
        const booked = (value: Amount) => (books ? money(value) : null);
        return {
          currency,
          billed: money(billedTotal),
          collected: money(
            sum(payments.filter((row) => row.currency === currency).map((row) => row.amount)),
          ),
          revenue: money(books ? mine.revenue : billedTotal),
          badDebt: money(mine.badDebt),
          expenses: booked(mine.expenses),
          payroll: booked(mine.payroll),
          supplierPayments: booked(
            sum(
              supplierPayments
                .filter((row) => row.invoice.currency === currency)
                .map((row) => row.amount),
            ),
          ),
          cashIn: booked(mine.cashIn),
          cashOut: booked(mine.cashOut),
          // By days past the due date; "current" is not yet due.
          aging: {
            current: aged(today, null),
            days30: aged(older(30), today),
            days60: aged(older(60), older(30)),
            older: aged(null, older(60)),
          },
        };
      }),
      byCategory: groups(
        invoices.flatMap((row) => row.lines.map((line) => ({ ...line, currency: row.currency }))),
        (row) => `${row.currency} ${row.category}`,
      ).map(({ rows }) => ({
        currency: rows[0]!.currency,
        category: rows[0]!.category,
        amount: money(sum(rows.map((row) => row.amount))),
      })),
      byMethod: groups(payments, (row) => `${row.currency} ${row.method}`).map(({ rows }) => ({
        currency: rows[0]!.currency,
        method: rows[0]!.method,
        amount: money(sum(rows.map((row) => row.amount))),
      })),
      months: groups(
        lines,
        (line) => `${fromDate(line.journal.occurredOn).slice(0, 7)} ${line.journal.currency}`,
      ).map(({ value, rows }) => {
        const [month = '', currency = ''] = value.split(' ');
        const mine = this.figures(rows);
        return {
          month,
          currency,
          revenue: money(mine.revenue),
          expenses: money(mine.expenses.add(mine.payroll)),
          cashIn: money(mine.cashIn),
          cashOut: money(mine.cashOut),
        };
      }),
    };
  }

  /** Invoices issued and payments received in the period. */
  async export(actor: Principal, range: FinanceRange, meta: RequestMeta, view?: string) {
    const billing = this.access.billing(actor);
    const dates = { gte: toDate(range.from), lte: toDate(range.to) };
    const [invoices, payments] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where: { ...billing, status: { in: ['ISSUED', 'VOID'] }, issuedOn: dates },
        include: { resident: { select: { reference: true } } },
        orderBy: { number: 'asc' },
      }),
      this.prisma.payment.findMany({
        where: { ...billing, receivedOn: dates },
        include: { resident: { select: { reference: true } } },
        orderBy: { receiptNumber: 'asc' },
      }),
    ]);
    const summary = view ? await this.report(actor, range) : null;
    const views: Record<string, (string | null)[][]> = summary
      ? {
          residents: [
            ['Resident', 'Reference', 'Currency', 'Billed', 'Collected', 'Owed', 'Overdue'],
            ...summary.byResident.map((r) => [
              r.resident,
              r.reference,
              r.currency,
              r.billed,
              r.collected,
              r.outstanding,
              r.overdue,
            ]),
          ],
          places: [
            ['Facility', 'Branch', 'Currency', 'Billed', 'Collected', 'Owed'],
            ...summary.byPlace.map((r) => [
              r.facility,
              r.branch ?? '',
              r.currency,
              r.billed,
              r.collected,
              r.outstanding,
            ]),
          ],
          expenses: [
            ['Category', 'Currency', 'Amount'],
            ...summary.byExpenseCategory.map((r) => [r.category, r.currency, r.amount]),
          ],
        }
      : {};
    const rows = views[view ?? ''] ?? [
      ['Type', 'Number', 'Date', 'Resident reference', 'Currency', 'Amount', 'Owed', 'Status'],
      ...invoices.map((row) => [
        'Invoice',
        row.number ?? '',
        fromDate(row.issuedOn!),
        row.resident.reference,
        row.currency,
        money(row.total),
        money(row.balance),
        row.status,
      ]),
      ...payments.map((row) => [
        'Payment',
        row.receiptNumber,
        fromDate(row.receivedOn),
        row.resident.reference,
        row.currency,
        money(row.amount),
        '',
        row.status,
      ]),
    ];
    await this.prisma.$transaction(async (tx) => {
      await this.access.record(
        actor,
        'finance.exported',
        'finance_report',
        `${range.from}.${range.to}`.slice(0, 36),
        actor.scope.facilityId ?? null,
        meta,
        tx,
      );
    });
    return {
      fileName: `finance-${range.from}-to-${range.to}.csv`,
      csv: rows.map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
  }
}
