/**
 * Pure pay calculation in decimal arithmetic. CareNest holds no tax or contribution rates of its
 * own: every statutory figure comes from a rule an organization entered and approved.
 */
import type { PayStep } from '@carenest/types';
import { Prisma } from '../../generated/prisma/client.js';

const { Decimal } = Prisma;
type Money = InstanceType<typeof Decimal>;

/** Half-up to two decimal places, applied to every component as it is computed. */
export const money = (value: Money | string | number): Money =>
  new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const sum = (values: Money[]) => values.reduce((total, value) => total.plus(value), money(0));
export const text = (value: Money | string | number) => new Decimal(value).toFixed(2);

export interface PayInput {
  salary: {
    payType: 'MONTHLY' | 'HOURLY';
    basicAmount: string;
    overtimeRate: string;
    components: { label: string; kind: 'ALLOWANCE' | 'DEDUCTION'; amount: string }[];
  };
  /** Calendar days in the pay period, and how many of them the person was employed. */
  periodDays: number;
  employedDays: number;
  unpaidLeaveDays: number;
  /** Closed attendance hours, used for hourly pay. */
  hours: string;
  overtimeHours: string;
  adjustments: { label: string; kind: 'EARNING' | 'DEDUCTION'; amount: string }[];
  rules: Rule[];
}

export interface Rule {
  name: string;
  kind: 'EMPLOYEE_DEDUCTION' | 'TAX' | 'EMPLOYER_CONTRIBUTION';
  method: 'PERCENT' | 'BRACKETS' | 'FIXED';
  base: 'BASIC' | 'GROSS';
  rate: string | null;
  amount: string | null;
  brackets: { upTo: string | null; rate: string }[] | null;
}

export interface PayResult {
  gross: string;
  deductions: string;
  employerContributions: string;
  net: string;
  steps: PayStep[];
  warnings: string[];
}

/** Each band's rate applies only to the part of the base that falls inside it. */
export function progressive(base: Money, bands: { upTo: string | null; rate: string }[]): Money {
  let floor = new Decimal(0);
  let total = new Decimal(0);
  for (const band of bands) {
    const ceiling = band.upTo === null ? base : Decimal.min(base, band.upTo);
    if (ceiling.gt(floor)) total = total.plus(ceiling.minus(floor).times(band.rate).div(100));
    if (band.upTo === null || base.lte(band.upTo)) break;
    floor = new Decimal(band.upTo);
  }
  return money(total);
}

function applyRule(rule: Rule, base: Money): { amount: Money; detail: string } {
  const of = `${rule.base.toLowerCase()} ${text(base)}`;
  if (rule.method === 'FIXED') return { amount: money(rule.amount!), detail: 'Fixed amount' };
  if (rule.method === 'PERCENT') {
    return {
      amount: money(base.times(rule.rate!).div(100)),
      detail: `${Number(rule.rate)}% of ${of}`,
    };
  }
  return { amount: progressive(base, rule.brackets!), detail: `Banded rates on ${of}` };
}

export function calculatePay(input: PayInput): PayResult {
  const steps: PayStep[] = [];
  const warnings: string[] = [];
  const add = (label: string, kind: PayStep['kind'], amount: Money, detail: string) => {
    steps.push({ label, kind, amount: text(amount), detail });
    return amount;
  };
  const { salary, periodDays, employedDays } = input;

  let basic: Money;
  if (salary.payType === 'HOURLY') {
    basic = add(
      'Hours worked',
      'EARNING',
      money(new Decimal(salary.basicAmount).times(input.hours)),
      `${text(input.hours)} hours at ${text(salary.basicAmount)}`,
    );
    if (new Decimal(input.hours).isZero()) warnings.push('No attendance hours in this period.');
  } else {
    const part = employedDays < periodDays;
    basic = add(
      'Basic salary',
      'EARNING',
      part
        ? money(new Decimal(salary.basicAmount).times(employedDays).div(periodDays))
        : money(salary.basicAmount),
      part
        ? `${text(salary.basicAmount)} for ${employedDays} of ${periodDays} days`
        : 'Whole period',
    );
    if (input.unpaidLeaveDays > 0) {
      // Reduces the basic pay itself, so rules see the pay actually earned.
      const reduction = money(
        new Decimal(salary.basicAmount).times(input.unpaidLeaveDays).div(periodDays),
      );
      const taken = Decimal.min(reduction, basic);
      add(
        'Unpaid leave',
        'EARNING',
        taken.negated(),
        `${input.unpaidLeaveDays} of ${periodDays} calendar days`,
      );
      basic = basic.minus(taken);
    }
  }

  const earnings = [basic];
  if (new Decimal(input.overtimeHours).gt(0)) {
    earnings.push(
      add(
        'Overtime',
        'EARNING',
        money(new Decimal(salary.overtimeRate).times(input.overtimeHours)),
        `${text(input.overtimeHours)} hours at ${text(salary.overtimeRate)}`,
      ),
    );
  }
  for (const item of salary.components.filter((c) => c.kind === 'ALLOWANCE')) {
    earnings.push(add(item.label, 'EARNING', money(item.amount), 'Allowance'));
  }
  for (const item of input.adjustments.filter((a) => a.kind === 'EARNING')) {
    earnings.push(add(item.label, 'EARNING', money(item.amount), 'Adjustment'));
  }
  const gross = sum(earnings);

  const deductions: Money[] = [];
  const employer: Money[] = [];
  for (const rule of input.rules) {
    const { amount, detail } = applyRule(rule, rule.base === 'BASIC' ? basic : gross);
    if (rule.kind === 'EMPLOYER_CONTRIBUTION') {
      employer.push(add(rule.name, 'EMPLOYER', amount, detail));
    } else {
      deductions.push(add(rule.name, 'DEDUCTION', amount, detail));
    }
  }
  for (const item of salary.components.filter((c) => c.kind === 'DEDUCTION')) {
    deductions.push(add(item.label, 'DEDUCTION', money(item.amount), 'Recurring deduction'));
  }
  for (const item of input.adjustments.filter((a) => a.kind === 'DEDUCTION')) {
    deductions.push(add(item.label, 'DEDUCTION', money(item.amount), 'Adjustment'));
  }
  const withheld = sum(deductions);
  const net = gross.minus(withheld);
  if (net.lt(0)) warnings.push('Deductions exceed pay. Correct this before submitting.');

  return {
    gross: text(gross),
    deductions: text(withheld),
    employerContributions: text(sum(employer)),
    net: text(net),
    steps,
    warnings,
  };
}
