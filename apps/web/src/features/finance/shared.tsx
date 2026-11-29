'use client';

import type { FinanceOptions, MoneyRow } from '@carenest/types';
import { useState } from 'react';
import { useRecords } from '@/components/forms/record-list';
import { State } from '@/features/clinical/shared';

export const useFinanceOptions = (enabled = true) =>
  useRecords<FinanceOptions>('finance/options', enabled);

/** A decimal string with thousands separators, without passing through binary numbers. */
export function figure(value: string): string {
  const [whole = '', cents] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return cents === undefined ? grouped : `${grouped}.${cents}`;
}
export const cash = (currency: string, value: string) => `${currency} ${figure(value)}`;
export const cashList = (rows: MoneyRow[]) =>
  rows.map((row) => cash(row.currency, row.amount)).join(', ');

/** What was typed, as a number; blank stays invalid rather than becoming zero. */
export const typed = (value: string | undefined) => (value?.trim() ? Number(value) : '-');

/** One key per dialog, so a repeated click cannot record money twice. */
export function useRequestKey() {
  const [key] = useState(() => crypto.randomUUID());
  return { 'idempotency-key': key };
}

const LABELS: Record<string, string> = {
  ISSUED: 'Awaiting payment',
  PART_PAID: 'Part paid',
};
export const MoneyState = ({ value }: { value: string }) => (
  <State value={value === 'ISSUED' ? 'REQUESTED' : value} label={LABELS[value]} />
);
