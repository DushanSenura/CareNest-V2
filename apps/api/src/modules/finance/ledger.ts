/**
 * The financial ledger. Every money event writes one balanced entry in the same transaction as the
 * record that caused it. Entries are never edited: a correction is another entry.
 */
import { Prisma } from '../../generated/prisma/client.js';
import type { JournalKind, LedgerAccount } from '../../generated/prisma/enums.js';

export const Decimal = Prisma.Decimal;
export type Amount = Prisma.Decimal;
export const ZERO = new Decimal(0);
export const sum = (values: (Amount | number | null)[]) =>
  values.reduce<Amount>((total, value) => total.add(value ?? 0), ZERO);
export const money = (value: Amount) => value.toFixed(2);
export const cents = (value: Amount) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export interface Entry {
  organizationId: string;
  facilityId: string | null;
  kind: JournalKind;
  sourceId: string;
  occurredOn: Date;
  currency: string;
  memo: string;
  userId: string | null;
}

/** Positive amounts debit an account and negative amounts credit it; they must sum to zero. */
export async function postJournal(
  tx: Prisma.TransactionClient,
  entry: Entry,
  lines: [LedgerAccount, Amount][],
): Promise<void> {
  const used = lines.filter(([, amount]) => !amount.isZero());
  if (!sum(used.map(([, amount]) => amount)).isZero()) {
    throw new Error('A journal entry must balance');
  }
  if (used.length === 0) return;
  await tx.journal.create({
    data: {
      ...entry,
      memo: entry.memo.slice(0, 200),
      lines: { create: used.map(([account, amount]) => ({ account, amount })) },
    },
  });
}
