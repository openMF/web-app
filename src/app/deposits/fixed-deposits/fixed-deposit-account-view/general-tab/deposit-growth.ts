/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date as Fineract sends it: year, month (from 1) and day. */
type FineractDate = number[];

interface EnumValue {
  id?: number;
  value: string;
}

interface DepositTransaction {
  id: number;
  date: FineractDate;
  runningBalance?: number;
  reversed?: boolean;
  transactionType?: { withdrawal?: boolean; accrual?: boolean };
}

/** The part of a fixed deposit account that the General tab shows. */
export interface FixedDepositAccount {
  id: number;
  externalId?: string;
  fieldOfficerName?: string;
  status: {
    value: string;
    submittedAndPendingApproval?: boolean;
    approved?: boolean;
    active?: boolean;
    matured?: boolean;
    closed?: boolean;
    prematureClosed?: boolean;
    rejected?: boolean;
    withdrawnByApplicant?: boolean;
  };
  timeline: {
    submittedOnDate?: FineractDate;
    approvedOnDate?: FineractDate;
    activatedOnDate?: FineractDate;
    closedOnDate?: FineractDate;
  };
  currency: { code: string };
  depositAmount: number;
  maturityAmount?: number;
  maturityDate?: FineractDate;
  depositPeriod?: number;
  depositPeriodFrequency?: EnumValue;
  nominalAnnualInterestRate?: number;
  isRateChartOverridden?: boolean;
  interestCompoundingPeriodType?: EnumValue;
  interestPostingPeriodType?: EnumValue;
  interestCalculationType?: EnumValue;
  interestCalculationDaysInYearType?: EnumValue;
  preClosurePenalApplicable?: boolean;
  preClosurePenalInterest?: number;
  preClosurePenalInterestOnType?: EnumValue;
  withHoldTax?: boolean;
  taxGroup?: { name: string };
  onAccountClosure?: EnumValue;
  /** Posted interest is moved to the linked savings account, so the balance does not grow to the maturity amount. */
  transferInterestToSavings?: boolean;
  summary?: {
    accountBalance?: number;
    totalDeposits?: number;
    totalWithdrawals?: number;
    totalInterestEarned?: number;
    totalInterestPosted?: number;
  };
  transactions?: DepositTransaction[];
}

/** Where a deposit is in its life. "stopped" covers rejected and withdrawn applications and any unknown status. */
export type DepositStage = 'pending' | 'approved' | 'active' | 'matured' | 'closed' | 'closedEarly' | 'stopped';

/** Balance at the end of a day, counted in days from the start of the deposit. */
export interface GrowthPoint {
  day: number;
  balance: number;
}

export interface DepositGrowth {
  start: Date;
  /** Day the deposit matures, the day of its last transaction if that is later, or today without an estimate. */
  lastDay: number;
  /** Balances after each day with transactions, oldest first. Empty before the deposit is made. */
  actual: GrowthPoint[];
  /** Day up to which the balance is known, null when nothing has been deposited yet. */
  knownUntil: number | null;
  /** From the last known balance to the maturity amount, null when there is nothing left to grow. */
  expected: { from: GrowthPoint; to: GrowthPoint } | null;
}

export interface NextStep {
  name: string;
  permission: string;
}

const NEXT_STEPS: Partial<Record<DepositStage, NextStep>> = {
  pending: { name: 'Approve', permission: 'APPROVE_FIXEDDEPOSITACCOUNT' },
  approved: { name: 'Activate', permission: 'ACTIVATE_FIXEDDEPOSITACCOUNT' },
  matured: { name: 'Close', permission: 'CLOSE_FIXEDDEPOSITACCOUNT' }
};

export function toDay(value?: FineractDate): Date | null {
  return value?.length >= 3 ? new Date(value[0], value[1] - 1, value[2]) : null;
}

/** Whole days between two dates. Goes through UTC, because a day with a clock change is not 24 hours long. */
export function daysBetween(from: Date, to: Date): number {
  const utc = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((utc(to) - utc(from)) / 86400000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function depositStage(status: FixedDepositAccount['status']): DepositStage {
  // Fineract also marks these applications as closed.
  if (status.rejected || status.withdrawnByApplicant) {
    return 'stopped';
  }
  if (status.submittedAndPendingApproval) {
    return 'pending';
  }
  if (status.approved) {
    return 'approved';
  }
  if (status.active) {
    return 'active';
  }
  if (status.matured) {
    return 'matured';
  }
  if (status.prematureClosed) {
    return 'closedEarly';
  }
  return status.closed ? 'closed' : 'stopped';
}

export function nextStep(stage: DepositStage): NextStep | null {
  return NEXT_STEPS[stage] ?? null;
}

/** First day of the deposit. Before the activation, Fineract counts the term from the day of the application. */
export function depositStart(account: FixedDepositAccount): Date | null {
  const { activatedOnDate, submittedOnDate } = account.timeline;
  return toDay(activatedOnDate ?? submittedOnDate);
}

/** Interest posted so far as a share (0 to 1) of all the interest expected at maturity. */
export function interestShare(account: FixedDepositAccount): number | null {
  const expected = (account.maturityAmount ?? 0) - account.depositAmount;
  if (expected <= 0) {
    return null;
  }
  return Math.min(Math.max((account.summary?.totalInterestPosted ?? 0) / expected, 0), 1);
}

/** The balance of the deposit over time. Null when there is no stretch of time to draw. */
export function depositGrowth(account: FixedDepositAccount, today: Date): DepositGrowth | null {
  const stage = depositStage(account.status);
  const start = depositStart(account);
  const maturity = toDay(account.maturityDate);
  if (stage === 'stopped' || !start || !maturity) {
    return null;
  }

  const actual = dailyBalances(account, start);
  const maturityDay = daysBetween(start, maturity);
  const lastDay = Math.max(maturityDay, actual.at(-1)?.day ?? 0);
  if (lastDay <= 0) {
    return null;
  }

  const isPlanned = stage === 'pending' || stage === 'approved';
  if (isPlanned ? account.transferInterestToSavings : actual.length === 0) {
    return null;
  }
  const todayDay = Math.min(Math.max(daysBetween(start, today), actual.at(-1)?.day ?? 0), lastDay);
  const knownUntil = isPlanned ? null : stage === 'active' ? todayDay : lastDay;
  const from = isPlanned
    ? { day: 0, balance: account.depositAmount }
    : { day: knownUntil, balance: actual.at(-1).balance };
  const canGrow =
    (isPlanned || stage === 'active') &&
    !account.transferInterestToSavings &&
    from.day < maturityDay &&
    account.maturityAmount > 0;
  // Without an estimate nothing is known about the coming days, so the chart ends today.
  const shownUntil = canGrow || stage !== 'active' ? lastDay : todayDay;
  if (shownUntil <= 0) {
    return null;
  }

  return {
    start,
    lastDay: shownUntil,
    actual,
    knownUntil,
    expected: canGrow ? { from, to: { day: maturityDay, balance: account.maturityAmount } } : null
  };
}

/** Balance on a day: the known one, or the expected one on the way to the maturity amount. */
export function balanceOn(growth: DepositGrowth, day: number): { balance: number; isExpected: boolean } {
  const { actual, expected, knownUntil } = growth;
  if (expected && (knownUntil === null || day > knownUntil)) {
    const { from, to } = expected;
    const progress = Math.min((day - from.day) / (to.day - from.day), 1);
    // Interest is added to the balance, so the way to maturity is a curve and not a straight line.
    const balance =
      from.balance > 0
        ? from.balance * (to.balance / from.balance) ** progress
        : from.balance + (to.balance - from.balance) * progress;
    return { balance, isExpected: true };
  }
  const known = actual.filter((point) => point.day <= day).at(-1) ?? actual[0];
  return { balance: known.balance, isExpected: false };
}

/** Round values around the given ones, lowest first. */
export function axisTicks(values: number[]): number[] {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const rough = (high - low || Math.abs(high) / 10 || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    [
      1,
      2,
      5,
      10
    ]
      .map((factor) => factor * magnitude)
      .find((candidate) => candidate >= rough * 0.999),
    0.01
  );
  const first = Math.floor(low / step + 1e-6);
  const last = Math.max(Math.ceil(high / step - 1e-6), first + 1);
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)));
}

/** The balance after the last transaction of each day. The payout of a closed deposit is left out. */
function dailyBalances(account: FixedDepositAccount, start: Date): GrowthPoint[] {
  const stage = depositStage(account.status);
  const isClosed = stage === 'closed' || stage === 'closedEarly';
  const closedOn = toDay(account.timeline.closedOnDate);
  const balances = new Map<number, number>();

  (account.transactions ?? [])
    .filter(({ reversed, runningBalance, transactionType }) => {
      return !reversed && !transactionType?.accrual && typeof runningBalance === 'number';
    })
    .map((transaction) => ({ transaction, date: toDay(transaction.date) }))
    .filter(({ transaction, date }) => {
      const isPayout = isClosed && transaction.transactionType?.withdrawal && closedOn && date >= closedOn;
      return date >= start && !isPayout;
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.transaction.id - b.transaction.id)
    .forEach(({ transaction, date }) => balances.set(daysBetween(start, date), transaction.runningBalance));

  return Array.from(
    balances,
    ([
      day,
      balance
    ]) => ({ day, balance })
  );
}
