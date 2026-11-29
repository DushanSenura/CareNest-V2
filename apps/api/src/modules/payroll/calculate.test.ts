// Every rate here is invented for the test. None is a statutory figure.
import { describe, expect, it } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import { calculatePay, money, type PayInput, progressive } from './calculate.js';

const input = (extra: Partial<PayInput> = {}): PayInput => ({
  salary: {
    payType: 'MONTHLY',
    basicAmount: '100000.00',
    overtimeRate: '750.50',
    components: [],
  },
  periodDays: 30,
  employedDays: 30,
  unpaidLeaveDays: 0,
  hours: '0',
  overtimeHours: '0',
  adjustments: [],
  rules: [],
  ...extra,
});

const percent = {
  method: 'PERCENT' as const,
  base: 'BASIC' as const,
  amount: null,
  brackets: null,
};

describe('pay calculation', () => {
  it('adds earnings and takes deductions without binary rounding', () => {
    const result = calculatePay(
      input({
        salary: {
          payType: 'MONTHLY',
          basicAmount: '0.10',
          overtimeRate: '0',
          components: [{ label: 'Allowance', kind: 'ALLOWANCE', amount: '0.20' }],
        },
      }),
    );
    expect(result).toMatchObject({ gross: '0.30', net: '0.30', warnings: [] });
  });

  it('prorates a part month and unpaid leave from calendar days', () => {
    expect(calculatePay(input({ employedDays: 15 })).gross).toBe('50000.00');
    const leave = calculatePay(input({ unpaidLeaveDays: 2 }));
    expect(leave.gross).toBe('93333.33');
    expect(leave.steps.map((step) => step.amount)).toEqual(['100000.00', '-6666.67']);
  });

  it('pays hourly staff from attendance and overtime from its own rate', () => {
    const result = calculatePay(
      input({
        salary: {
          payType: 'HOURLY',
          basicAmount: '500.00',
          overtimeRate: '750.50',
          components: [],
        },
        hours: '160.25',
        overtimeHours: '2.5',
      }),
    );
    expect(result.gross).toBe('82001.25');
  });

  it('applies approved rules to their base and keeps employer amounts apart', () => {
    const result = calculatePay(
      input({
        adjustments: [{ label: 'Bonus', kind: 'EARNING', amount: '10000.00' }],
        rules: [
          { ...percent, name: 'Staff fund', kind: 'EMPLOYEE_DEDUCTION', rate: '5' },
          { ...percent, name: 'Employer fund', kind: 'EMPLOYER_CONTRIBUTION', rate: '7.5' },
          {
            name: 'Banded levy',
            kind: 'TAX',
            method: 'BRACKETS',
            base: 'GROSS',
            rate: null,
            amount: null,
            brackets: [
              { upTo: '50000', rate: '0' },
              { upTo: '100000', rate: '10' },
              { upTo: null, rate: '20' },
            ],
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      gross: '110000.00',
      deductions: '12000.00',
      employerContributions: '7500.00',
      net: '98000.00',
    });
  });

  it('applies each band only inside its range', () => {
    const bands = [
      { upTo: '100', rate: '0' },
      { upTo: null, rate: '10' },
    ];
    const at = (value: string) => progressive(new Prisma.Decimal(value), bands).toFixed(2);
    expect([at('0'), at('100'), at('100.05'), at('200')]).toEqual([
      '0.00',
      '0.00',
      '0.01',
      '10.00',
    ]);
  });

  it('rounds half up and warns when deductions exceed pay', () => {
    expect(money('2.345').toFixed(2)).toBe('2.35');
    const result = calculatePay(
      input({ adjustments: [{ label: 'Advance', kind: 'DEDUCTION', amount: '200000.00' }] }),
    );
    expect(result.net).toBe('-100000.00');
    expect(result.warnings).toHaveLength(1);
  });
});
