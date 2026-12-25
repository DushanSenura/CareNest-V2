/**
 * Salaries, approved rules and pay runs. Preparation, approval and payment authorization are held
 * by different people. Marking a run paid records an authorization: no money is moved.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PayrollLineEntry,
  PayrollRuleEntry,
  PayrollRunDetail,
  PayrollRunSummary,
  PayStep,
  Payslip,
  PayslipSummary,
  SalaryEntry,
} from '@carenest/types';
import type {
  CreatePayrollRunInput,
  PaginationQuery,
  PayrollActionInput,
  PayrollLineInput,
  PayrollPaymentInput,
  PayrollReturnInput,
  PayrollRuleInput,
  SalaryInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PayrollRunStatus } from '../../generated/prisma/enums.js';
import { leaveTypesOf } from '../hr/leave-types.service.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { rule } from '../care/common.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { postJournal, sum } from '../finance/ledger.js';
import { employeeName, HrAccess, invalid, person } from '../hr/common.js';
import { hoursOf } from '../hr/time.service.js';
import { calculatePay, type Rule, text } from './calculate.js';

type Adjustments = PayrollLineInput['adjustments'];
type Components = SalaryInput['components'];
interface Calculation {
  steps: PayStep[];
  warnings: string[];
}

const DAY = 86_400_000;
const span = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY) + 1;
const later = (a: Date, b: Date) => (a > b ? a : b);
const earlier = (a: Date, b: Date) => (a < b ? a : b);

const lineInclude = { employee: { include: { user: person } } } as const;
type LineRow = Prisma.PayrollLineGetPayload<{ include: typeof lineInclude }>;
const runInclude = { lines: { select: { gross: true, net: true } } } as const;
type RunRow = Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>;

const total = (values: { toString(): string }[]) =>
  text(values.reduce<number>((sum, value) => sum + Math.round(Number(value) * 100), 0) / 100);

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
  ) {}

  private log(
    actor: Principal,
    action: string,
    type: string,
    id: string,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      type,
      id,
      { organizationId: this.access.organization(actor) },
      meta,
      tx,
      'PAYROLL',
    );
  }

  // Salaries

  async salaries(actor: Principal, employeeId: string): Promise<SalaryEntry[]> {
    await this.access.employee(actor, employeeId);
    const rows = await this.prisma.salaryStructure.findMany({
      where: { employeeId },
      orderBy: { effectiveFrom: 'desc' },
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.recordedById),
    );
    return rows.map((row) => ({
      id: row.id,
      effectiveFrom: fromDate(row.effectiveFrom),
      payType: row.payType,
      currency: row.currency,
      basicAmount: text(row.basicAmount),
      overtimeRate: text(row.overtimeRate),
      components: (row.components as unknown as Components).map((c) => ({
        ...c,
        amount: text(c.amount),
      })),
      note: row.note,
      recordedBy: names(row.recordedById),
    }));
  }

  /** Pay details are added with a start date; earlier ones stay as they were. */
  async addSalary(actor: Principal, employeeId: string, input: SalaryInput, meta: RequestMeta) {
    const owner = await this.access.employee(actor, employeeId);
    this.access.assertNotSelf(actor, owner);
    return this.prisma.$transaction(async (tx) => {
      const { effectiveFrom, ...fields } = input;
      const day = toDate(effectiveFrom);
      if (await tx.salaryStructure.count({ where: { employeeId, effectiveFrom: day } })) {
        throw rule('SALARY_EXISTS', 'Pay details already start on that day. Use a later date.');
      }
      const row = await tx.salaryStructure.create({
        data: { ...fields, employeeId, effectiveFrom: day, recordedById: actor.userId },
      });
      await this.log(actor, 'salary.recorded', 'salary_structure', row.id, meta, tx);
      return { id: row.id };
    });
  }

  // Rules

  async rules(actor: Principal): Promise<PayrollRuleEntry[]> {
    const rows = await this.prisma.payrollRule.findMany({
      where: { organizationId: this.access.organization(actor) },
      orderBy: [{ status: 'asc' }, { name: 'asc' }, { effectiveFrom: 'desc' }],
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((r) => [r.proposedById, ...(r.approvedById ? [r.approvedById] : [])]),
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind,
      method: row.method,
      base: row.base,
      rate: row.rate?.toString() ?? null,
      amount: row.amount ? text(row.amount) : null,
      brackets: row.brackets as PayrollRuleEntry['brackets'],
      effectiveFrom: fromDate(row.effectiveFrom),
      basis: row.basis,
      status: row.status,
      proposedBy: names(row.proposedById),
      approvedBy: row.approvedById ? names(row.approvedById) : null,
      mine: row.proposedById === actor.userId,
    }));
  }

  async proposeRule(actor: Principal, input: PayrollRuleInput, meta: RequestMeta) {
    const organizationId = this.access.organization(actor);
    const { effectiveFrom, rate, amount, brackets, ...fields } = input;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.payrollRule.create({
        data: {
          ...fields,
          organizationId,
          effectiveFrom: toDate(effectiveFrom),
          rate: input.method === 'PERCENT' ? rate : null,
          amount: input.method === 'FIXED' ? amount : null,
          brackets:
            input.method === 'BRACKETS'
              ? brackets!.map((band) => ({
                  upTo: band.upTo === null ? null : String(band.upTo),
                  rate: String(band.rate),
                }))
              : undefined,
          proposedById: actor.userId,
        },
      });
      await this.log(actor, 'payroll_rule.proposed', 'payroll_rule', row.id, meta, tx);
      return { id: row.id };
    });
  }

  async decideRule(
    actor: Principal,
    id: string,
    decision: 'approve' | 'retire',
    meta: RequestMeta,
  ) {
    const organizationId = this.access.organization(actor);
    const row = await this.prisma.payrollRule.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException('Rule not found.');
    if (decision === 'approve' && row.proposedById === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_RULE',
        message: 'Someone other than the proposer must approve a rule.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const retire = { status: 'RETIRED', retiredAt: now, retiredById: actor.userId } as const;
      if (decision === 'approve') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.payroll.${organizationId}`}))`;
        // A newly approved rule replaces the one of the same name.
        await tx.payrollRule.updateMany({
          where: { organizationId, name: row.name, kind: row.kind, status: 'APPROVED' },
          data: retire,
        });
      }
      const updated = await tx.payrollRule.updateMany({
        where: {
          id,
          status: decision === 'approve' ? 'PROPOSED' : { in: ['PROPOSED', 'APPROVED'] },
        },
        data:
          decision === 'approve'
            ? { status: 'APPROVED', approvedAt: now, approvedById: actor.userId }
            : retire,
      });
      if (!updated.count) throw rule('RULE_DECIDED', 'This rule can no longer be changed.');
      await this.log(actor, `payroll_rule.${decision}d`, 'payroll_rule', id, meta, tx);
    });
    return this.rules(actor);
  }

  // Runs

  async runs(actor: Principal, query: PaginationQuery) {
    const where: Prisma.PayrollRunWhereInput = {
      organizationId: this.access.organization(actor),
      ...(query.search ? { label: contains(query.search) } : {}),
    };
    const [rows, count] = await this.prisma.$transaction([
      this.prisma.payrollRun.findMany({
        where,
        include: runInclude,
        orderBy: [{ periodFrom: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.payrollRun.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.preparedById),
    );
    return new Page(
      rows.map((row) => this.summary(row, names)),
      count,
      query,
    );
  }

  private summary(row: RunRow, names: (id: string) => string): PayrollRunSummary {
    return {
      id: row.id,
      label: row.label,
      periodFrom: fromDate(row.periodFrom),
      periodTo: fromDate(row.periodTo),
      currency: row.currency,
      status: row.status,
      employees: row.lines.length,
      gross: total(row.lines.map((line) => line.gross)),
      net: total(row.lines.map((line) => line.net)),
      preparedBy: names(row.preparedById),
    };
  }

  async run(actor: Principal, id: string): Promise<PayrollRunDetail> {
    const row = await this.find(actor, id);
    const lines = await this.prisma.payrollLine.findMany({
      where: { runId: id },
      include: lineInclude,
      orderBy: { employee: { number: 'asc' } },
    });
    const names = await namesOf(
      this.prisma,
      [row.preparedById, row.approvedById, row.paidById].filter((v): v is string => !!v),
    );
    const included = new Set(lines.map((line) => line.employeeId));
    const missing =
      row.status === 'DRAFT'
        ? (await this.eligible(this.prisma, row)).filter((e) => !included.has(e.id))
        : [];
    const may = (permission: Parameters<Principal['permissions']['has']>[0]) =>
      actor.permissions.has(permission);
    const mine = row.preparedById === actor.userId;
    const approvedByMe = row.approvedById === actor.userId;
    const draft = row.status === 'DRAFT';
    return {
      ...this.summary({ ...row, lines: lines.map(({ gross, net }) => ({ gross, net })) }, names),
      deductions: total(lines.map((line) => line.deductions)),
      employerContributions: total(lines.map((line) => line.employerContributions)),
      note: row.note,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      approved: row.approvedAt
        ? { by: names(row.approvedById!), at: row.approvedAt.toISOString() }
        : null,
      paid: row.paidAt
        ? {
            by: names(row.paidById!),
            at: row.paidAt.toISOString(),
            reference: row.paymentReference ?? '',
          }
        : null,
      lines: lines.map((line) => this.line(line)),
      missing: missing.map(employeeName),
      can: {
        edit: draft && may('payroll.prepare'),
        submit: draft && may('payroll.prepare') && lines.length > 0,
        approve: row.status === 'SUBMITTED' && may('payroll.approve') && !mine,
        pay: row.status === 'APPROVED' && may('payroll.pay') && !mine && !approvedByMe,
        cancel: draft && may('payroll.prepare'),
      },
      version: row.version,
    };
  }

  private line(row: LineRow): PayrollLineEntry {
    const calculation = row.calculation as unknown as Calculation;
    return {
      id: row.id,
      employee: employeeName(row.employee),
      number: row.employee.number,
      hours: text(row.hours),
      overtimeHours: text(row.overtimeHours),
      adjustments: (row.adjustments as unknown as Adjustments).map((a) => ({
        ...a,
        amount: text(a.amount),
      })),
      gross: text(row.gross),
      deductions: text(row.deductions),
      employerContributions: text(row.employerContributions),
      net: text(row.net),
      steps: calculation.steps,
      warnings: calculation.warnings,
    };
  }

  async createRun(actor: Principal, input: CreatePayrollRunInput, meta: RequestMeta) {
    const organizationId = this.access.organization(actor);
    const periodFrom = toDate(input.periodFrom);
    const periodTo = toDate(input.periodTo);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.payroll.${organizationId}`}))`;
      const overlap = await tx.payrollRun.count({
        where: {
          organizationId,
          currency: input.currency,
          status: { not: 'CANCELLED' },
          periodFrom: { lte: periodTo },
          periodTo: { gte: periodFrom },
        },
      });
      if (overlap) {
        throw rule('PERIOD_OVERLAP', 'A pay run already covers some of that period.');
      }
      const row = await tx.payrollRun.create({
        data: {
          organizationId,
          label: input.label,
          currency: input.currency,
          periodFrom,
          periodTo,
          preparedById: actor.userId,
        },
      });
      await this.calculateLines(tx, row);
      await this.log(actor, 'payroll_run.created', 'payroll_run', row.id, meta, tx);
      return { id: row.id };
    });
  }

  /** Reads salaries, attendance, leave and approved rules again. Manual entries are kept. */
  async recalculate(actor: Principal, id: string, input: PayrollActionInput, meta: RequestMeta) {
    const row = await this.draft(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, 'DRAFT', { preparedById: actor.userId });
      await this.calculateLines(tx, row);
      await this.log(actor, 'payroll_run.calculated', 'payroll_run', id, meta, tx);
    });
    return this.run(actor, id);
  }

  async editLine(actor: Principal, lineId: string, input: PayrollLineInput, meta: RequestMeta) {
    const line = await this.prisma.payrollLine.findFirst({
      where: { id: lineId, run: { organizationId: this.access.organization(actor) } },
      include: { employee: true },
    });
    if (!line) throw new NotFoundException('Pay line not found.');
    this.access.assertNotSelf(actor, line.employee);
    const row = await this.draft(actor, line.runId);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, row.id, input.version, 'DRAFT', { preparedById: actor.userId });
      await this.calculateLines(tx, row, {
        employeeId: line.employeeId,
        overtimeHours: input.overtimeHours,
        adjustments: input.adjustments,
      });
      await this.log(actor, 'payroll_line.adjusted', 'payroll_run', row.id, meta, tx);
    });
    return this.run(actor, row.id);
  }

  async submit(actor: Principal, id: string, input: PayrollActionInput, meta: RequestMeta) {
    await this.draft(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const lines = await tx.payrollLine.findMany({
        where: { runId: id },
        select: { net: true },
      });
      if (!lines.length) throw rule('EMPTY_RUN', 'There is nobody to pay in this run.');
      if (lines.some((line) => line.net.lt(0))) {
        throw rule('NEGATIVE_PAY', 'Correct the lines where deductions exceed pay.');
      }
      await this.move(tx, id, input.version, 'DRAFT', {
        status: 'SUBMITTED',
        submittedAt: new Date(),
        preparedById: actor.userId,
        note: null,
      });
      await this.log(actor, 'payroll_run.submitted', 'payroll_run', id, meta, tx);
    });
    return this.run(actor, id);
  }

  async decide(
    actor: Principal,
    id: string,
    input: PayrollActionInput | PayrollReturnInput,
    meta: RequestMeta,
  ) {
    const row = await this.find(actor, id);
    if (row.status !== 'SUBMITTED') {
      throw rule('RUN_STATE', 'Only a submitted run can be approved or returned.');
    }
    const returned = 'note' in input;
    if (!returned) this.assertSeparate(actor, [row.preparedById]);
    await this.prisma.$transaction(async (tx) => {
      await this.move(
        tx,
        id,
        input.version,
        'SUBMITTED',
        returned
          ? { status: 'DRAFT', note: input.note, submittedAt: null }
          : { status: 'APPROVED', approvedAt: new Date(), approvedById: actor.userId },
      );
      await this.log(
        actor,
        returned ? 'payroll_run.returned' : 'payroll_run.approved',
        'payroll_run',
        id,
        meta,
        tx,
      );
    });
    return this.run(actor, id);
  }

  async pay(actor: Principal, id: string, input: PayrollPaymentInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (row.status !== 'APPROVED') {
      throw rule('RUN_STATE', 'Only an approved run can be marked as paid.');
    }
    this.assertSeparate(actor, [row.preparedById, row.approvedById!]);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, 'APPROVED', {
        status: 'PAID',
        paidAt: new Date(),
        paidById: actor.userId,
        paymentReference: input.paymentReference,
      });
      // The ledger records the cost, what was paid and what was withheld.
      const paid = await tx.payrollRun.findUniqueOrThrow({
        where: { id },
        include: { lines: { select: { gross: true, net: true } } },
      });
      const gross = sum(paid.lines.map((line) => line.gross));
      const net = sum(paid.lines.map((line) => line.net));
      await postJournal(
        tx,
        {
          organizationId: paid.organizationId,
          facilityId: null,
          kind: 'PAYROLL',
          sourceId: id,
          occurredOn: toDate(new Date().toISOString().slice(0, 10)),
          currency: paid.currency,
          memo: `Payroll ${paid.label}`,
          userId: actor.userId,
        },
        [
          ['PAYROLL_EXPENSE', gross],
          ['CASH', net.neg()],
          ['PAYROLL_DEDUCTIONS', net.sub(gross)],
        ],
      );
      await this.log(actor, 'payroll_run.paid', 'payroll_run', id, meta, tx);
    });
    return this.run(actor, id);
  }

  async cancel(actor: Principal, id: string, input: PayrollActionInput, meta: RequestMeta) {
    await this.draft(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, 'DRAFT', { status: 'CANCELLED' });
      await this.log(actor, 'payroll_run.cancelled', 'payroll_run', id, meta, tx);
    });
    return this.run(actor, id);
  }

  /** One line per person, for the accounts team. Contains pay, so it is audited. */
  async export(actor: Principal, id: string, meta: RequestMeta) {
    if (!actor.permissions.has('payroll.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Payroll access is required.' });
    }
    const detail = await this.run(actor, id);
    const header = [
      'Employee number',
      'Name',
      'Currency',
      'Gross',
      'Deductions',
      'Net',
      'Employer contributions',
      'Status',
    ];
    const lines = detail.lines.map((line) => [
      line.number,
      line.employee.name,
      detail.currency,
      line.gross,
      line.deductions,
      line.net,
      line.employerContributions,
      detail.status,
    ]);
    await this.log(actor, 'payroll_run.exported', 'payroll_run', id, meta);
    return {
      fileName: `payroll-${detail.periodFrom}-to-${detail.periodTo}.csv`,
      csv: [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
  }

  // Payslips

  async myPayslips(actor: Principal): Promise<PayslipSummary[]> {
    const own = actor.scope.organizationId ? await this.access.own(actor) : null;
    if (!own) return [];
    const rows = await this.prisma.payrollLine.findMany({
      where: { employeeId: own.id, run: { status: { in: ['APPROVED', 'PAID'] } } },
      include: { run: true },
      orderBy: { run: { periodFrom: 'desc' } },
    });
    return rows.map((row) => ({
      id: row.id,
      run: {
        label: row.run.label,
        periodFrom: fromDate(row.run.periodFrom),
        periodTo: fromDate(row.run.periodTo),
        currency: row.run.currency,
      },
      status: row.run.status as 'APPROVED' | 'PAID',
      net: text(row.net),
    }));
  }

  /** A payslip exists once the run is approved. Only its owner and payroll staff see it. */
  async payslip(actor: Principal, lineId: string, meta: RequestMeta): Promise<Payslip> {
    const organizationId = this.access.organization(actor);
    const row = await this.prisma.payrollLine.findFirst({
      where: {
        id: lineId,
        run: { organizationId, status: { in: ['APPROVED', 'PAID'] } },
        ...(actor.permissions.has('payroll.read') ? {} : { employee: { userId: actor.userId } }),
      },
      include: {
        employee: { include: { user: person } },
        run: { include: { organization: { select: { name: true } } } },
      },
    });
    if (!row) throw new NotFoundException('Payslip not found.');
    await this.log(actor, 'payslip.viewed', 'payroll_line', lineId, meta);
    const calculation = row.calculation as unknown as Calculation;
    return {
      id: row.id,
      organization: row.run.organization.name,
      employee: employeeName(row.employee),
      number: row.employee.number,
      jobTitle: row.employee.jobTitle,
      run: {
        label: row.run.label,
        periodFrom: fromDate(row.run.periodFrom),
        periodTo: fromDate(row.run.periodTo),
        currency: row.run.currency,
      },
      status: row.run.status as 'APPROVED' | 'PAID',
      paidAt: row.run.paidAt?.toISOString() ?? null,
      gross: text(row.gross),
      deductions: text(row.deductions),
      employerContributions: text(row.employerContributions),
      net: text(row.net),
      steps: calculation.steps,
    };
  }

  // Calculation

  /** People employed during the period who have pay details in the run's currency. */
  private async eligible(
    db: Prisma.TransactionClient,
    run: { organizationId: string; periodFrom: Date; periodTo: Date },
  ) {
    return db.employee.findMany({
      where: {
        organizationId: run.organizationId,
        startedOn: { lte: run.periodTo },
        OR: [{ endedOn: null }, { endedOn: { gte: run.periodFrom } }],
      },
      include: { user: person },
      orderBy: { number: 'asc' },
    });
  }

  private async calculateLines(
    tx: Prisma.TransactionClient,
    run: {
      id: string;
      organizationId: string;
      currency: string;
      periodFrom: Date;
      periodTo: Date;
    },
    change?: { employeeId: string; overtimeHours: number; adjustments: Adjustments },
  ) {
    const rules: Rule[] = (
      await tx.payrollRule.findMany({
        where: {
          organizationId: run.organizationId,
          status: 'APPROVED',
          effectiveFrom: { lte: run.periodFrom },
        },
        orderBy: { name: 'asc' },
      })
    ).map((row) => ({
      name: row.name,
      kind: row.kind,
      method: row.method,
      base: row.base,
      rate: row.rate?.toString() ?? null,
      amount: row.amount?.toString() ?? null,
      brackets: row.brackets as Rule['brackets'],
    }));
    const existing = await tx.payrollLine.findMany({ where: { runId: run.id } });
    const people = (await this.eligible(tx, run)).filter(
      (employee) => !change || employee.id === change.employeeId,
    );
    const periodDays = span(run.periodFrom, run.periodTo);
    for (const employee of people) {
      const salaries = await tx.salaryStructure.findMany({
        where: {
          employeeId: employee.id,
          currency: run.currency,
          effectiveFrom: { lte: run.periodTo },
        },
        orderBy: { effectiveFrom: 'desc' },
        take: 2,
      });
      const salary = salaries[0];
      const previous = existing.find((line) => line.employeeId === employee.id);
      if (previous) await tx.payrollLine.delete({ where: { id: previous.id } });
      if (!salary) continue;

      const start = later(employee.startedOn, run.periodFrom);
      const end = employee.endedOn ? earlier(employee.endedOn, run.periodTo) : run.periodTo;
      const attendance = await tx.attendanceEntry.findMany({
        where: {
          employeeId: employee.id,
          superseded: false,
          voided: false,
          workDate: { gte: start, lte: end },
        },
      });
      const hours = attendance.reduce(
        (sum, entry) => sum + (entry.clockOut ? hoursOf(entry.clockIn, entry.clockOut) : 0),
        0,
      );
      const kinds = await leaveTypesOf(tx, employee.organizationId);
      const unpaid = await tx.leaveRequest.findMany({
        where: {
          employeeId: employee.id,
          type: { in: kinds.filter((kind) => !kind.paid).map((kind) => kind.code) },
          status: 'APPROVED',
          startsOn: { lte: end },
          endsOn: { gte: start },
        },
      });
      // Leave spanning two periods counts the calendar days that fall inside each.
      const unpaidLeaveDays = unpaid.reduce(
        (sum, leave) =>
          sum +
          Math.min(
            Number(leave.days),
            span(later(leave.startsOn, start), earlier(leave.endsOn, end)),
          ),
        0,
      );
      const overtimeHours = change?.overtimeHours ?? Number(previous?.overtimeHours ?? 0);
      const adjustments =
        change?.adjustments ?? ((previous?.adjustments ?? []) as unknown as Adjustments);
      const result = calculatePay({
        salary: {
          payType: salary.payType,
          basicAmount: salary.basicAmount.toString(),
          overtimeRate: salary.overtimeRate.toString(),
          components: (salary.components as unknown as Components).map((c) => ({
            ...c,
            amount: String(c.amount),
          })),
        },
        periodDays,
        employedDays: span(start, end),
        unpaidLeaveDays,
        hours: hours.toFixed(2),
        overtimeHours: overtimeHours.toFixed(2),
        adjustments: adjustments.map((a) => ({ ...a, amount: String(a.amount) })),
        rules,
      });
      const warnings = [...result.warnings];
      if (salaries.length > 1 && salary.effectiveFrom > run.periodFrom) {
        warnings.push(
          'Pay details changed during the period; the later ones apply to the whole period.',
        );
      }
      if (employee.status === 'SUSPENDED') {
        warnings.push('This employment is suspended. Confirm what is due.');
      }
      if (salary.payType === 'HOURLY' && attendance.some((entry) => !entry.clockOut)) {
        warnings.push('An attendance entry is still open and is not counted.');
      }
      await tx.payrollLine.create({
        data: {
          runId: run.id,
          employeeId: employee.id,
          hours: hours.toFixed(2),
          overtimeHours: overtimeHours.toFixed(2),
          adjustments,
          gross: result.gross,
          deductions: result.deductions,
          employerContributions: result.employerContributions,
          net: result.net,
          calculation: {
            steps: result.steps,
            warnings,
          } as unknown as Prisma.InputJsonObject,
        },
      });
    }
    if (change && !people.length)
      throw invalid('lineId', 'That person is no longer in the period.');
  }

  private assertSeparate(actor: Principal, others: string[]) {
    if (others.includes(actor.userId)) {
      throw new ForbiddenException({
        code: 'SEGREGATION_OF_DUTIES',
        message: 'Preparation, approval and payment need different people.',
      });
    }
  }

  private async find(actor: Principal, id: string) {
    const row = await this.prisma.payrollRun.findFirst({
      where: { id, organizationId: this.access.organization(actor) },
      include: runInclude,
    });
    if (!row) throw new NotFoundException('Pay run not found.');
    return row;
  }

  private async draft(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (row.status !== 'DRAFT') {
      throw rule('RUN_STATE', 'Only a draft run can be changed.');
    }
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: PayrollRunStatus,
    data: Prisma.PayrollRunUncheckedUpdateManyInput,
  ) {
    const updated = await tx.payrollRun.updateMany({
      where: { id, version, status: from },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }
}
