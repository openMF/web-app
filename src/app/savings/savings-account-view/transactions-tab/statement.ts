/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  SavingsAccountTransaction,
  SavingsAccountTransactionType
} from 'app/savings/models/savings-account-transaction.model';

/** What a transaction does to the balance. */
export type Flow = 'in' | 'out' | 'none';

export interface MonthRow {
  kind: 'month';
  /** First day of the month. */
  date: Date;
  /** Money in and out, or null when the rest of the month is on another page. */
  totals: { in: number; out: number } | null;
  /** Balance at the end of the month, or null when it is not known from the transactions shown. */
  closingBalance: number | null;
}

export interface TransactionRow {
  kind: 'transaction';
  transaction: SavingsAccountTransaction;
  flow: Flow;
  /** False when the row above has the same date. */
  startsDay: boolean;
}

export type StatementRow = MonthRow | TransactionRow;

/** Balance at the end of a day with transactions. */
export interface DayBalance {
  date: Date;
  balance: number;
  /** Money in and out. Zero when the day started on another page, as the amounts there are not known. */
  in: number;
  out: number;
  /** Transactions of the day, oldest first. */
  transactionIds: number[];
}

export interface StatementOptions {
  sortOrder: 'asc' | 'desc';
  /** Whether other pages have transactions before the first or after the last one in the list. */
  continuesBefore: boolean;
  continuesAfter: boolean;
  /** Whether a filter leaves out transactions that change the balance. */
  isFiltered: boolean;
}

/**
 * Fineract's SavingsAccountTransactionType ids that leave the balance as it was: waived charges, accruals,
 * the steps of an account transfer between offices, escheat, and holds and releases.
 */
const TYPES_WITHOUT_EFFECT = new Set([
  6,
  10,
  12,
  13,
  14,
  15,
  19,
  20,
  21
]);

export function isDebit(type: SavingsAccountTransactionType): boolean {
  return (
    type.withdrawal === true ||
    type.feeDeduction === true ||
    type.overdraftInterest === true ||
    type.withholdTax === true
  );
}

export function flowOf({ transactionType, entryType }: SavingsAccountTransaction): Flow {
  if (
    TYPES_WITHOUT_EFFECT.has(transactionType.id) ||
    transactionType.amountHold ||
    transactionType.amountRelease ||
    transactionType.accrual
  ) {
    return 'none';
  }
  return isDebit(transactionType) || entryType === 'DEBIT' ? 'out' : 'in';
}

export function toDate([
  year,
  month,
  day
]: number[]): Date {
  return new Date(year, month - 1, day);
}

/** Balance before the transaction, or null when the transaction does not say. */
export function balanceBefore(transaction: SavingsAccountTransaction): number | null {
  const flow = flowOf(transaction);
  if (transaction.reversed || flow === 'none' || !Number.isFinite(transaction.runningBalance)) {
    return null;
  }
  const change = flow === 'in' ? transaction.amount : -transaction.amount;
  // Rounded to hide the binary fractions of the subtraction.
  return Math.round((transaction.runningBalance - change) * 1e6) / 1e6;
}

/** Lists the transactions under their months, in the order they came. */
export function buildStatement(
  transactions: SavingsAccountTransaction[],
  { sortOrder, continuesBefore, continuesAfter, isFiltered }: StatementOptions
): StatementRow[] {
  const months: SavingsAccountTransaction[][] = [];
  for (const transaction of transactions) {
    const month = months.at(-1);
    if (month && month[0].date[0] === transaction.date[0] && month[0].date[1] === transaction.date[1]) {
      month.push(transaction);
    } else {
      months.push([transaction]);
    }
  }

  return months.flatMap((month, index) => {
    const isComplete = !(index === 0 && continuesBefore) && !(index === months.length - 1 && continuesAfter);
    const [
      year,
      monthNumber
    ] = month[0].date;
    const header: MonthRow = {
      kind: 'month',
      date: new Date(year, monthNumber - 1, 1),
      totals: isComplete ? totalsOf(month) : null,
      closingBalance:
        isComplete && !isFiltered
          ? balanceAfter(sortOrder === 'asc' ? months.slice(0, index + 1).flat() : months.slice(index).flat().reverse())
          : null
    };
    const rows = month.map<TransactionRow>((transaction, row) => ({
      kind: 'transaction',
      transaction,
      flow: flowOf(transaction),
      startsDay: row === 0 || month[row - 1].date[2] !== transaction.date[2]
    }));
    return [
      header,
      ...rows
    ];
  });
}

/**
 * The balance at the end of each day with transactions, oldest first. Reversed transactions do not count.
 * A day that may go on on another page is left out, as its last balance is not known.
 */
export function dailyBalances(
  transactions: SavingsAccountTransaction[],
  { sortOrder, continuesBefore, continuesAfter }: Omit<StatementOptions, 'isFiltered'>
): DayBalance[] {
  const ordered = oldestFirst(transactions, sortOrder);
  const days: DayBalance[] = [];
  let balance: number | null = null;
  for (const transaction of ordered) {
    if (transaction.reversed || !Number.isFinite(transaction.runningBalance)) {
      continue;
    }
    const date = toDate(transaction.date);
    let day = days.at(-1);
    if (day?.date.getTime() !== date.getTime()) {
      day = { date, balance: 0, in: 0, out: 0, transactionIds: [] };
      days.push(day);
    }
    const flow = flowOf(transaction);
    if (flow !== 'none') {
      day[flow] += transaction.amount;
      balance = transaction.runningBalance;
    }
    // See balanceAfter for the rows that do not change the balance.
    day.balance = balance ?? transaction.runningBalance;
    day.transactionIds.push(transaction.id);
  }

  const isAscending = sortOrder === 'asc';
  const olderOnOtherPage = isAscending ? continuesBefore : continuesAfter;
  const newerOnOtherPage = isAscending ? continuesAfter : continuesBefore;
  if (olderOnOtherPage && isDayOf(days[0], ordered[0])) {
    days[0].in = 0;
    days[0].out = 0;
  }
  if (newerOnOtherPage && isDayOf(days.at(-1), ordered.at(-1))) {
    days.pop();
  }
  return days;
}

/** Round values for an axis that holds zero and all the balances, lowest first. */
export function axisTicks(balances: number[]): number[] {
  const low = Math.min(0, ...balances);
  const high = Math.max(0, ...balances);
  if (low === high) {
    return [0];
  }
  const rough = (high - low) / 3;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const step =
    [
      1,
      2,
      2.5,
      5
    ]
      .map((factor) => factor * magnitude)
      .find((value) => value >= rough) ?? 10 * magnitude;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
}

function isDayOf(day: DayBalance | undefined, transaction: SavingsAccountTransaction): boolean {
  return !!day && day.date.getTime() === toDate(transaction.date).getTime();
}

function totalsOf(transactions: SavingsAccountTransaction[]): { in: number; out: number } {
  const totals = { in: 0, out: 0 };
  for (const transaction of transactions) {
    const flow = flowOf(transaction);
    if (!transaction.reversed && flow !== 'none') {
      totals[flow] += transaction.amount;
    }
  }
  return totals;
}

/**
 * Balance after the last of the transactions, oldest first. Fineract leaves posted interest out of the balance
 * of an accrual, so rows that do not change the balance are only used when there is no other one.
 */
function balanceAfter(transactions: SavingsAccountTransaction[]): number | null {
  const counted = transactions.filter(({ reversed, runningBalance }) => !reversed && Number.isFinite(runningBalance));
  const last = counted.filter((transaction) => flowOf(transaction) !== 'none').at(-1) ?? counted.at(-1);
  return last?.runningBalance ?? null;
}

function oldestFirst(transactions: SavingsAccountTransaction[], sortOrder: 'asc' | 'desc') {
  return sortOrder === 'asc' ? transactions : [...transactions].reverse();
}
