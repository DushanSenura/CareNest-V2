import { looksLikeCardNumber } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import { invoiceState } from './billing.service.js';
import { cents, Decimal, money, sum } from './ledger.js';
import { available } from './payments.service.js';

describe('card numbers', () => {
  it('recognises a card number however it is spaced', () => {
    for (const text of ['4111111111111111', 'paid 4111-1111-1111-1111', '5500 0000 0000 0004']) {
      expect(looksLikeCardNumber(text), text).toBe(true);
    }
  });

  it('allows references that are not card numbers', () => {
    for (const text of ['TX-20261129-0001', '1234567890123', 'slip 4111111111111112', '077']) {
      expect(looksLikeCardNumber(text), text).toBe(false);
    }
  });
});

describe('money', () => {
  it('adds decimals exactly and rounds half up', () => {
    expect(money(sum([new Decimal('0.10'), new Decimal('0.20')]))).toBe('0.30');
    expect(money(cents(new Decimal('2.005')))).toBe('2.01');
  });

  it('counts only money neither applied nor held for a refund as available', () => {
    const payment = {
      status: 'RECORDED',
      amount: new Decimal(100),
      allocations: [{ amount: new Decimal(60) }, { amount: new Decimal(-10) }],
      refunds: [
        { amount: new Decimal(20), status: 'REQUESTED' },
        { amount: new Decimal(30), status: 'REJECTED' },
      ],
    };
    expect(money(available(payment))).toBe('30.00');
    expect(money(available({ ...payment, status: 'REVERSED' }))).toBe('0.00');
  });

  it('describes an invoice from what is owed and when', () => {
    const row = {
      status: 'ISSUED',
      total: new Decimal(100),
      balance: new Decimal(100),
      dueOn: new Date('2027-03-10T00:00:00Z'),
    };
    expect(invoiceState(row, '2027-03-10')).toBe('ISSUED');
    expect(invoiceState({ ...row, balance: new Decimal(40) }, '2027-03-10')).toBe('PART_PAID');
    expect(invoiceState(row, '2027-03-11')).toBe('OVERDUE');
    expect(invoiceState({ ...row, balance: new Decimal(0) }, '2027-03-11')).toBe('PAID');
    expect(invoiceState({ ...row, status: 'DRAFT' }, '2027-03-11')).toBe('DRAFT');
  });
});
