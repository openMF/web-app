/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import moment from 'moment';
import { ChargeAppliesToCode } from 'app/products/charges/models/charge.model';
import { roundToCurrency, WithdrawableAccount, withdrawableBalance } from 'app/savings/shared/withdrawable-balance';
import { Currency } from 'app/shared/models/general.model';

type FineractDate = number[] | string;

interface EnumValue {
  id?: number;
  code?: string;
  value?: string;
}

export interface SavingsCharge {
  isActive?: boolean;
  amount?: number;
  percentage?: number;
  chargeTimeType?: { code?: string };
  chargeCalculationType?: { code?: string };
}

export interface SavingsSummary {
  accountBalance?: number;
  availableBalance?: number;
  totalDeposits?: number;
  totalWithdrawals?: number;
  totalWithdrawalFees?: number;
  totalAnnualFees?: number;
  totalFeeCharge?: number;
  totalPenaltyCharge?: number;
  totalWithholdTax?: number;
  totalOverdraftInterestDerived?: number;
  totalInterestEarned?: number;
  totalInterestPosted?: number;
  interestNotPosted?: number;
  interestPostedTillDate?: FineractDate;
  lastInterestCalculationDate?: FineractDate;
}

/** The fields of a savings account that the General tab shows. */
export interface SavingsAccount extends Omit<WithdrawableAccount, 'summary' | 'currency' | 'charges'> {
  id: number;
  externalId?: string;
  fieldOfficerName?: string;
  currency: Currency;
  status: EnumValue & { submittedAndPendingApproval?: boolean; approved?: boolean; active?: boolean };
  subStatus?: EnumValue & { block?: boolean; blockCredit?: boolean; blockDebit?: boolean };
  timeline: { activatedOnDate?: FineractDate };
  summary: SavingsSummary;
  charges?: SavingsCharge[];
  onHoldFunds?: number;
  lockinPeriodFrequency?: number;
  lockinPeriodFrequencyType?: EnumValue;
  minRequiredOpeningBalance?: number;
  nominalAnnualInterestRate?: number;
  interestCompoundingPeriodType?: EnumValue;
  interestPostingPeriodType?: EnumValue;
  interestCalculationType?: EnumValue;
  interestCalculationDaysInYearType?: EnumValue;
  minBalanceForInterestCalculation?: number;
  minOverdraftForInterestCalculation?: number;
  withdrawalFee?: { amount: number };
  annualFee?: { amount: number };
  lienAllowed?: boolean;
  maxAllowedLienLimit?: number;
  withHoldTax?: boolean;
  taxGroup?: { name?: string };
  lastActiveTransactionDate?: FineractDate;
  daysToInactive?: number;
  daysToDormancy?: number;
  daysToEscheat?: number;
}

export type SavingsStage = 'pending' | 'approved' | 'active' | 'other';

/** Why no money can leave an active account, however much is on it. */
export type WithdrawalBlock = { reason: 'blocked' | 'withdrawalsBlocked' } | { reason: 'locked'; until: Date };

/** What of the balance can leave the account, and what has to stay. */
export interface SavingsFunds {
  balance: number;
  onHold: number;
  /** Held because the client guarantees a loan with it. */
  guarantees: number;
  /** Minimum balance that Fineract enforces. */
  minimum: number;
  /** Overdraft that a withdrawal can use. */
  overdraft: number;
  /** What can leave the account, fees included. */
  limit: number;
  /** Withdrawal fee of the largest withdrawal. */
  fee: number;
  /** Overdraft fee of the largest withdrawal. */
  overdraftFee: number;
  /** Largest withdrawal that still leaves room for its fees. */
  withdrawable: number;
  /** How much the account has less than what has to stay in it. */
  shortBy: number;
}

/** One part of the bar. All parts together are the balance and the overdraft that can be used. */
export interface FundsPart {
  name: 'minimum' | 'held' | 'own' | 'leaving' | 'overdraft';
  amount: number;
}

export interface WithdrawalCheck {
  amount: number;
  fee: number;
  /** Taken on top when the withdrawal brings the balance below zero. */
  overdraftFee: number;
  /** How much the amount is above the largest one. Zero when the withdrawal is possible. */
  overBy: number;
  balanceAfter: number;
  withdrawableAfter: number;
}

export type BalanceStepName =
  'deposits' | 'interest' | 'withdrawals' | 'fees' | 'penalties' | 'overdraftInterest' | 'tax' | 'other';

export interface BalanceStep {
  name: BalanceStepName;
  /** Positive when it raised the balance. */
  change: number;
  /** Position of the bar in percent of the chart. */
  start: number;
  width: number;
}

export interface BalanceSteps {
  steps: BalanceStep[];
  balance: { start: number; width: number };
  /** Position of zero in percent. Above 0 only when the account went below zero. */
  zero: number;
}

/** Fineract's SavingsPeriodFrequencyType ids. */
const PERIOD_UNITS = [
  'days',
  'weeks',
  'months',
  'years'
] as const;

/** Parts below this come from adding up decimals, not from money. */
const ROUNDING = 1e-6;

export function toDay(value?: FineractDate): Date | null {
  if (Array.isArray(value)) {
    return value.length >= 3 ? new Date(value[0], value[1] - 1, value[2]) : null;
  }
  const parsed = value ? moment(value, 'YYYY-MM-DD', true) : null;
  return parsed?.isValid() ? parsed.toDate() : null;
}

export function savingsStage(status: SavingsAccount['status']): SavingsStage {
  if (status.submittedAndPendingApproval) {
    return 'pending';
  }
  if (status.approved) {
    return 'approved';
  }
  return status.active ? 'active' : 'other';
}

/**
 * Last day of the lock-in, from which on money can be withdrawn. Fineract refuses withdrawals before
 * it but does not send it, so it is worked out the same way: from the activation and the lock-in period.
 */
export function lockedUntil(account: SavingsAccount): Date | null {
  const activated = toDay(account.timeline.activatedOnDate);
  const unit = PERIOD_UNITS[account.lockinPeriodFrequencyType?.id ?? -1];
  return activated && unit && account.lockinPeriodFrequency
    ? moment(activated).add(account.lockinPeriodFrequency, unit).toDate()
    : null;
}

export function withdrawalBlock(account: SavingsAccount, today: Date): WithdrawalBlock | null {
  if (account.subStatus?.block) {
    return { reason: 'blocked' };
  }
  if (account.subStatus?.blockDebit) {
    return { reason: 'withdrawalsBlocked' };
  }
  const until = lockedUntil(account);
  return until && moment(today).isBefore(until, 'day') ? { reason: 'locked', until } : null;
}

export function savingsFunds(account: SavingsAccount): SavingsFunds {
  const round = (amount: number) => roundToCurrency(amount, account.currency);
  const balance = account.summary.accountBalance ?? 0;
  const available = account.summary.availableBalance ?? balance;
  const held = Math.max(round(balance - available), 0);
  const onHold = Math.min(account.savingsAmountOnHold ?? 0, held);
  const minimum = account.enforceMinRequiredBalance ? (account.minRequiredBalance ?? 0) : 0;
  const allowed = withdrawableBalance(account) ?? round(available - minimum);
  // Going below zero is of no use when the overdraft fee takes more than the overdraft adds.
  const overdraftPays = balance < 0 || round(allowed - overdraftFees(account)) > balance;
  const left = overdraftPays ? allowed : Math.min(allowed, balance);
  const limit = Math.max(left, 0);
  const withdrawable = largestWithdrawal(account, limit, balance);
  return {
    balance,
    onHold,
    guarantees: round(held - onHold),
    minimum,
    overdraft: round(left - (available - minimum)),
    limit,
    fee: limit > 0 ? withdrawalFeeOf(account, withdrawable) : 0,
    overdraftFee: overdraftFeeOf(account, balance, withdrawable),
    withdrawable,
    shortBy: Math.max(-left, 0)
  };
}

/**
 * Splits the balance for the bar. A withdrawal takes the client's own money before the overdraft.
 * @param leaving Amount and fees of the withdrawal being checked
 */
export function fundsParts(funds: SavingsFunds, leaving = 0): FundsPart[] {
  const positive = Math.max(funds.balance, 0);
  const minimum = Math.min(funds.minimum, positive);
  const held = Math.min(funds.onHold + funds.guarantees, positive - minimum);
  const own = positive - minimum - held;
  const overdraft = Math.max(funds.limit - own, 0);
  const taken = Math.min(leaving, funds.limit);
  const parts: FundsPart[] = [
    { name: 'minimum', amount: minimum },
    { name: 'held', amount: held },
    { name: 'own', amount: Math.max(own - taken, 0) },
    { name: 'leaving', amount: taken },
    { name: 'overdraft', amount: overdraft - Math.max(taken - own, 0) }
  ];
  return parts.filter((part) => part.amount >= ROUNDING);
}

/** Withdrawal fee that Fineract takes on top of a withdrawal. */
export function withdrawalFeeOf(account: SavingsAccount, amount: number): number {
  const fees = activeCharges(account, ChargeAppliesToCode.ChargeTimeTypeWithdrawalFee).map((charge) =>
    charge.chargeCalculationType?.code === ChargeAppliesToCode.ChargeCalculationTypePercentOfAmount
      ? roundLikeFineract((amount * (charge.percentage ?? 0)) / 100, account.currency)
      : (charge.amount ?? 0)
  );
  return roundToCurrency(sum(fees), account.currency);
}

/**
 * Overdraft fee that Fineract takes as well when a withdrawal and its withdrawal fee bring the balance
 * from zero or more to below zero. An account that is already below zero does not pay it again.
 */
export function overdraftFeeOf(account: SavingsAccount, balance: number, amount: number): number {
  const after = roundToCurrency(balance - amount - withdrawalFeeOf(account, amount), account.currency);
  return amount > 0 && balance >= 0 && after < 0 ? overdraftFees(account) : 0;
}

export function checkWithdrawal(account: SavingsAccount, funds: SavingsFunds, entered: number): WithdrawalCheck {
  const round = (value: number) => roundToCurrency(value, account.currency);
  const amount = roundLikeFineract(entered, account.currency);
  const fee = withdrawalFeeOf(account, amount);
  const overdraftFee = overdraftFeeOf(account, funds.balance, amount);
  const leaving = amount + fee + overdraftFee;
  const balanceAfter = round(funds.balance - leaving);
  return {
    amount,
    fee,
    overdraftFee,
    overBy: Math.max(round(amount - funds.withdrawable), 0),
    balanceAfter,
    withdrawableAfter: largestWithdrawal(account, round(funds.limit - leaving), balanceAfter)
  };
}

/** How deposits, interest, withdrawals and charges led to the balance, as bars that follow each other. */
export function balanceSteps(account: SavingsAccount): BalanceSteps {
  const summary = account.summary;
  const isZero = (amount: number) => roundToCurrency(amount, account.currency) === 0;
  const balance = summary.accountBalance ?? 0;
  const ownFees = (summary.totalWithdrawalFees ?? 0) + (summary.totalAnnualFees ?? 0);
  const changes: [
    BalanceStepName,
    number
  ][] = [
    [
      'deposits',
      summary.totalDeposits ?? 0
    ],
    [
      'interest',
      summary.totalInterestPosted ?? 0
    ],
    [
      'withdrawals',
      -(summary.totalWithdrawals ?? 0)
    ],
    [
      'fees',
      -(ownFees + (summary.totalFeeCharge ?? 0))
    ],
    [
      'penalties',
      -(summary.totalPenaltyCharge ?? 0)
    ],
    [
      'overdraftInterest',
      -(summary.totalOverdraftInterestDerived ?? 0)
    ],
    [
      'tax',
      -(summary.totalWithholdTax ?? 0)
    ]
  ];
  const rest = balance - sum(changes.map((change) => change[1]));
  if (!isZero(ownFees) && isZero(rest - ownFees)) {
    // With backdated transactions allowed, Fineract counts these fees in the total of all fees as well.
    changes[3][1] = -(summary.totalFeeCharge ?? 0);
  } else {
    changes.push([
      'other',
      rest
    ]);
  }

  const shown = changes.filter((change) => !isZero(change[1]));
  const levels = shown.reduce(
    (all, change) => [
      ...all,
      all.at(-1) + change[1]
    ],
    [0]
  );
  const lowest = Math.min(0, balance, ...levels);
  const range = Math.max(0, balance, ...levels) - lowest || 1;
  const bar = (from: number, to: number) => ({
    start: ((Math.min(from, to) - lowest) / range) * 100,
    width: (Math.abs(to - from) / range) * 100
  });
  return {
    steps: shown.map((change, index) => ({
      name: change[0],
      change: roundToCurrency(change[1], account.currency),
      ...bar(levels[index], levels[index + 1])
    })),
    balance: bar(0, balance),
    zero: ((0 - lowest) / range) * 100
  };
}

/** Largest amount that stays within the limit together with its fees. */
function largestWithdrawal(account: SavingsAccount, limit: number, balance: number): number {
  const round = (amount: number) => roundToCurrency(amount, account.currency);
  if (balance >= 0 && limit > balance) {
    // Below zero the overdraft fee comes off too, so stopping at zero can leave more.
    limit = Math.max(round(limit - overdraftFees(account)), balance);
  }
  const fixedFee = withdrawalFeeOf(account, 0);
  const sample = Math.max(limit, 1e6);
  const feeShare = (withdrawalFeeOf(account, sample) - fixedFee) / sample;
  const fits = (amount: number) => round(amount + withdrawalFeeOf(account, amount)) <= limit;
  const unit = 10 ** -(account.currency.decimalPlaces ?? 2);
  let most = Math.max(round((limit - fixedFee) / (1 + feeShare)), 0);
  // Every fee is rounded on its own, so the largest amount can be a few units lower or higher.
  while (most > 0 && !fits(most) && round(most - unit) < most) {
    most = round(most - unit);
  }
  while (fits(round(most + unit)) && round(most + unit) > most) {
    most = round(most + unit);
  }
  return most;
}

/**
 * Rounds to the currency with Fineract's default rounding mode: an exact half goes to the even digit,
 * so 0.015 gives 0.02 and 0.025 gives 0.02.
 */
function roundLikeFineract(amount: number, currency: Currency): number {
  const factor = 10 ** (currency.decimalPlaces ?? 2);
  // 15 digits take off what the binary number adds, so that a half is seen as one.
  const units = Number((amount * factor).toPrecision(15));
  const below = Math.floor(units);
  const isHalf = units - below === 0.5;
  return (isHalf ? below + Math.abs(below % 2) : Math.round(units)) / factor;
}

function activeCharges(account: SavingsAccount, chargeTime: ChargeAppliesToCode): SavingsCharge[] {
  return (account.charges ?? []).filter((charge) => charge.isActive && charge.chargeTimeType?.code === chargeTime);
}

function overdraftFees(account: SavingsAccount): number {
  const charges = activeCharges(account, ChargeAppliesToCode.ChargeTimeTypeOverdraftFee);
  return roundToCurrency(sum(charges.map((charge) => charge.amount ?? 0)), account.currency);
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
