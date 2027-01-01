/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOWN_PAYMENT_CHARGE_TIME_TYPE_ID, isDownPaymentCharge } from 'app/products/charges/models/charge.model';
import { monthEndDueDateStrategyId } from 'app/shared/loan/month-end-due-date/month-end-due-date';
import { SEMI_MONTHLY_FREQUENCY_TYPE } from 'app/shared/loan/semi-monthly/semi-monthly';
import type { Currency } from 'app/shared/models/general.model';
import type { LoanProduct } from '../../models/loan-product.model';

/** What a borrower would ask for. */
export interface LoanRequest {
  principal: number;
  repayments: number;
  /** In the product's own rate frequency, e.g. percent per month. */
  rate: number;
}

export interface EstimatedInstallment {
  /** 0 is the down payment. */
  number: number;
  dueDate: Date;
  principal: number;
  interest: number;
  fees: number;
  total: number;
  /** Principal still owed after this installment. */
  balance: number;
}

export interface RepaymentEstimate {
  installments: EstimatedInstallment[];
  /** Fees taken when the loan is paid out. */
  feesAtDisbursement: number;
  principal: number;
  interest: number;
  fees: number;
  total: number;
}

/** Ids of the Fineract enums the calculation depends on. */
const FREQUENCY = { DAYS: 0, WEEKS: 1, MONTHS: 2, YEARS: 3, SEMI_MONTHLY: SEMI_MONTHLY_FREQUENCY_TYPE } as const;
/** Rate frequency of a rate that covers the whole loan, however many repayments it has. */
const WHOLE_TERM = 4;
const PROGRESSIVE = 'PROGRESSIVE';
const EQUAL_PRINCIPAL = 0;
const FLAT = 1;
const DAILY = 0;
const ACTUAL_DAYS = 1;
export const CHARGE_TIME = {
  DISBURSEMENT: 1,
  INSTALLMENT: 8,
  TRANCHE_DISBURSEMENT: 12,
  DOWN_PAYMENT: DOWN_PAYMENT_CHARGE_TIME_TYPE_ID
} as const;
export const CHARGE_CALCULATION = {
  FLAT: 1,
  AMOUNT: 2,
  AMOUNT_AND_INTEREST: 3,
  INTEREST: 4,
  DISBURSEMENT_AMOUNT: 5
} as const;
const MS_PER_DAY = 86_400_000;

/** Rounds halves to the even neighbour, as Fineract does by default. */
export function roundHalfEven(value: number, step: number): number {
  const scaled = Number((value / step).toPrecision(13));
  const floor = Math.floor(scaled);
  const rest = scaled - floor;
  const units = rest === 0.5 ? floor + (floor % 2) : Math.round(scaled);
  return Number((units * step).toFixed(6));
}

/** The smallest amount of a currency: its last decimal, or the multiple it is rounded to. */
export function smallestAmount(currency: Currency | undefined): number {
  const decimals = currency?.decimalPlaces ?? 2;
  return decimals === 0 ? currency.inMultiplesOf || 1 : 10 ** -decimals;
}

/** Adds months. A day missing from a shorter month becomes its last day, or the first of the next month. */
function addMonths(date: Date, months: number, rollsForward = false): Date {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  const day = date.getDate() > lastDay && rollsForward ? lastDay + 1 : Math.min(date.getDate(), lastDay);
  return new Date(date.getFullYear(), date.getMonth() + months, day);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
      Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
      MS_PER_DAY
  );
}

/** Due dates on the two fixed days of a semi-monthly product. */
function semiMonthlyDates(product: LoanProduct, start: Date, earliest: Date, count: number): Date[] {
  const days = [
    product.firstRepaymentDayOfMonth ?? 1,
    product.secondRepaymentDayOfMonth ?? 15
  ];
  const dates: Date[] = [];
  for (let month = 0; dates.length < count; month++) {
    for (const day of days) {
      const lastDay = new Date(start.getFullYear(), start.getMonth() + month + 1, 0).getDate();
      const date = new Date(start.getFullYear(), start.getMonth() + month, Math.min(day, lastDay));
      if (date > start && date >= earliest && dates.length < count) {
        dates.push(date);
      }
    }
  }
  return dates;
}

export function dueDates(product: LoanProduct, start: Date, count: number): Date[] {
  const frequency = product.repaymentFrequencyType.id;
  const earliest = addDays(start, product.minimumDaysBetweenDisbursalAndFirstRepayment ?? 0);
  if (frequency === FREQUENCY.SEMI_MONTHLY) {
    return semiMonthlyDates(product, start, earliest, count);
  }
  const rollsForward = monthEndDueDateStrategyId(product.monthEndDueDateStrategy) === 'FIRST_DAY_OF_NEXT_MONTH';
  const after = (from: Date, periods: number) => {
    const steps = periods * product.repaymentEvery;
    switch (frequency) {
      case FREQUENCY.DAYS:
        return addDays(from, steps);
      case FREQUENCY.WEEKS:
        return addDays(from, steps * 7);
      case FREQUENCY.YEARS:
        return addMonths(from, steps * 12);
      default:
        return addMonths(from, steps, rollsForward);
    }
  };
  const isMoved = after(start, 1) < earliest;
  return Array.from({ length: count }, (_, index) => (isMoved ? after(earliest, index) : after(start, index + 1)));
}

function containsLeapDay(from: Date, to: Date): boolean {
  for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
    const leapDay = new Date(year, 1, 29);
    if (leapDay.getDate() === 29 && leapDay > from && leapDay <= to) {
      return true;
    }
  }
  return false;
}

/** Counts every day as a part of its own calendar year, so the days of a leap year weigh less. */
function calendarYearShare(from: Date, to: Date): number {
  let share = 0;
  let partStart = from;
  for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
    const partEnd = year === to.getFullYear() ? to : new Date(year, 11, 31);
    share += daysBetween(partStart, partEnd) / daysBetween(new Date(year, 0, 1), new Date(year + 1, 0, 1));
    partStart = partEnd;
  }
  return share;
}

/** The part of a year each period counts for when interest is worked out. */
function yearShares(product: LoanProduct, start: Date, dates: Date[]): number[] {
  const frequency = product.repaymentFrequencyType.id;
  const isMonthBased = frequency === FREQUENCY.MONTHS || frequency === FREQUENCY.YEARS;
  const fixedYear = product.daysInYearType?.id > 1 ? product.daysInYearType.id : null;
  const months = product.repaymentEvery * (frequency === FREQUENCY.YEARS ? 12 : 1);
  const countsMonthsOf30 = isMonthBased && product.daysInMonthType?.id === 30;
  const isProgressive = product.loanScheduleType?.code === PROGRESSIVE;
  const isDailyRate =
    product.interestRateFrequencyType?.id === FREQUENCY.DAYS ||
    (product.interestRateFrequencyType?.id === WHOLE_TERM && frequency === FREQUENCY.DAYS);
  // Cumulative schedules charge months of 30 days and rates per day on a year of 365 days.
  const followsCalendar =
    product.daysInYearType?.id === ACTUAL_DAYS && (isProgressive || (!countsMonthsOf30 && !isDailyRate));
  const onlyLeapDayPeriods = isProgressive && String(product.daysInYearCustomStrategy?.id) === 'FEB_29_PERIOD_ONLY';
  return dates.map((date, index) => {
    const from = index ? dates[index - 1] : start;
    const daysInYear = fixedYear ?? 365;
    if (product.interestCalculationPeriodType?.id === DAILY) {
      const days = countsMonthsOf30 ? months * 30 : daysBetween(from, date);
      if (!followsCalendar || (onlyLeapDayPeriods && !containsLeapDay(from, date))) {
        return days / daysInYear;
      }
      const isInOneYear = from.getFullYear() === date.getFullYear();
      const share = calendarYearShare(from, date);
      return countsMonthsOf30 && isInOneYear ? (share * days) / daysBetween(from, date) : share;
    }
    switch (frequency) {
      case FREQUENCY.DAYS:
        return product.repaymentEvery / daysInYear;
      case FREQUENCY.WEEKS:
        return product.repaymentEvery / 52;
      case FREQUENCY.SEMI_MONTHLY:
        return 1 / 24;
      default:
        return months / 12;
    }
  });
}

/** Fineract sets the equal payment of a cumulative daily schedule from periods of even length, leap year or not. */
function evenDailyShare(product: LoanProduct): number {
  const daysInYear = product.daysInYearType?.id > 1 ? product.daysInYearType.id : 365;
  const days =
    {
      [FREQUENCY.DAYS]: 1,
      [FREQUENCY.WEEKS]: 7,
      [FREQUENCY.YEARS]: daysInYear,
      [FREQUENCY.SEMI_MONTHLY]: 15
    }[product.repaymentFrequencyType.id] ?? 30;
  return (days * product.repaymentEvery) / daysInYear;
}

/** The payment that clears the balance in equal amounts, whatever the length of each period. */
function equalPayment(balance: number, rates: number[]): number {
  let growth = 1;
  let annuity = 0;
  for (const rate of rates) {
    growth *= 1 + rate;
    annuity = annuity * (1 + rate) + 1;
  }
  return (balance * growth) / annuity;
}

function chargeAmount(charge: any, base: { principal: number; interest: number; loan: number }): number {
  const chargedOn = {
    [CHARGE_CALCULATION.AMOUNT]: base.principal,
    [CHARGE_CALCULATION.AMOUNT_AND_INTEREST]: base.principal + base.interest,
    [CHARGE_CALCULATION.INTEREST]: base.interest,
    [CHARGE_CALCULATION.DISBURSEMENT_AMOUNT]: base.loan
  }[charge.chargeCalculationType?.id as number];
  if (chargedOn === undefined) {
    return charge.amount;
  }
  const amount = (chargedOn * charge.amount) / 100;
  return Math.min(Math.max(amount, charge.minCap ?? 0), charge.maxCap ?? Infinity);
}

/** Yearly rate in percent for a rate given in the product's own frequency. */
export function annualRate(product: LoanProduct, rate: number, repayments: number): number {
  if (product.interestRateFrequencyType?.id === WHOLE_TERM) {
    const daysInYear = product.daysInYearType?.id > 1 ? product.daysInYearType.id : 365;
    const periodsInYear =
      {
        [FREQUENCY.DAYS]: daysInYear,
        [FREQUENCY.WEEKS]: 52,
        [FREQUENCY.YEARS]: 1,
        [FREQUENCY.SEMI_MONTHLY]: 24
      }[product.repaymentFrequencyType.id] ?? 12;
    return (rate * periodsInYear) / (repayments * product.repaymentEvery);
  }
  const isPerMonth = product.interestRateFrequencyType?.id === FREQUENCY.MONTHS;
  const factor = product.interestRatePerPeriod
    ? product.annualInterestRate / product.interestRatePerPeriod
    : isPerMonth
      ? 12
      : 1;
  return rate * factor;
}

/**
 * Estimates the repayment schedule of a loan paid out in full on the start date.
 *
 * Fineract only calculates a schedule for a named client, which a product page does not have.
 */
export function estimateRepayments(
  product: LoanProduct,
  request: LoanRequest,
  start: Date,
  dates = dueDates(product, start, request.repayments)
): RepaymentEstimate {
  const smallest = smallestAmount(product.currency);
  const money = (value: number) => roundHalfEven(value, smallest);
  const loan = money(request.principal);
  const multiple = product.installmentAmountInMultiplesOf;
  const installmentAmount = (value: number) => money(multiple ? roundHalfEven(value, multiple) : value);
  const count = request.repayments;
  const yearlyRate = annualRate(product, request.rate, count) / 100;
  const rates = yearShares(product, start, dates).map((share) => share * yearlyRate);
  const isFlat = product.interestType?.id === FLAT;
  // Progressive schedules always use equal installments and leave the moratorium out.
  const isProgressive = product.loanScheduleType?.code === PROGRESSIVE;
  const isEqualPrincipal = !isProgressive && product.amortizationType?.id === EQUAL_PRINCIPAL;
  const principalGrace = isProgressive ? 0 : (product.graceOnPrincipalPayment ?? 0);
  const interestGrace = isProgressive ? 0 : (product.graceOnInterestPayment ?? 0);
  const interestFree = isProgressive ? 0 : (product.graceOnInterestCharged ?? 0);

  // Rounding can lift the down payment above a small loan.
  const downPayment = product.enableDownPayment
    ? Math.min(installmentAmount((loan * (product.disbursedAmountPercentageForDownPayment ?? 0)) / 100), loan)
    : 0;
  const financed = money(loan - downPayment);
  const charges = (product.charges ?? []).filter((charge) => !charge.penalty);
  const installmentCharges = charges.filter((charge) => charge.chargeTimeType?.id === CHARGE_TIME.INSTALLMENT);

  const principalInstallments = Math.max(count - principalGrace, 1);
  const flatInterest = money(
    rates.reduce((total, rate, index) => total + (index < interestFree ? 0 : financed * rate), 0)
  );
  const flatShare = money(flatInterest / Math.max(count - interestFree, 1));
  const isCumulativeDaily = !isProgressive && product.interestCalculationPeriodType?.id === DAILY;
  const paymentRates = isCumulativeDaily ? rates.map(() => evenDailyShare(product) * yearlyRate) : rates;
  const payment = isFlat
    ? installmentAmount((financed + flatInterest) / count)
    : installmentAmount(equalPayment(financed, paymentRates.slice(principalGrace)));
  const equalPrincipal = installmentAmount(financed / principalInstallments);

  const installments: EstimatedInstallment[] = [];
  if (downPayment) {
    const fees = charges
      .filter(isDownPaymentCharge)
      .reduce(
        (total, charge) =>
          total + money(chargeAmount(charge, { principal: downPayment, interest: 0, loan: downPayment })),
        0
      );
    installments.push({
      number: 0,
      dueDate: start,
      principal: downPayment,
      interest: 0,
      fees: money(fees),
      total: money(downPayment + fees),
      balance: financed
    });
  }

  let balance = financed;
  let interestLeft = flatInterest;
  let waitingInterest = 0;
  dates.forEach((dueDate, index) => {
    const isLast = index === count - 1;
    const isFree = index < interestFree;
    let accrued = 0;
    if (!isFree) {
      const flat = isLast ? interestLeft : Math.min(flatShare, interestLeft);
      accrued = isFlat ? flat : money(balance * rates[index]);
    }
    interestLeft = money(interestLeft - accrued);
    waitingInterest = money(waitingInterest + accrued);
    // Interest above the payment is carried to the next installment.
    const capsInterest = !isLast && !isFlat && !isEqualPrincipal && index >= principalGrace;
    const payable = capsInterest ? Math.min(waitingInterest, payment) : waitingInterest;
    const interest = index < interestGrace && !isLast ? 0 : payable;
    waitingInterest = money(waitingInterest - interest);

    let principal = 0;
    if (isLast) {
      principal = balance;
    } else if (index >= principalGrace) {
      // Cumulative flat loans round the principal and the interest of a payment on their own.
      const roundsParts = isFlat && !isProgressive;
      const due = roundsParts ? equalPrincipal + installmentAmount(accrued) - accrued : payment - interest;
      const planned = isEqualPrincipal ? equalPrincipal : money(due);
      principal = Math.min(Math.max(planned, 0), balance);
    }
    balance = money(balance - principal);
    const fees = installmentCharges.reduce(
      (total, charge) => total + money(chargeAmount(charge, { principal, interest, loan })),
      0
    );
    installments.push({
      number: index + 1,
      dueDate,
      principal,
      interest,
      fees: money(fees),
      total: money(principal + interest + fees),
      balance
    });
  });

  const sum = (key: 'principal' | 'interest' | 'fees') =>
    money(installments.reduce((total, installment) => total + installment[key], 0));
  const interest = sum('interest');
  const feesAtDisbursement = money(
    charges
      .filter((charge) => [
          CHARGE_TIME.DISBURSEMENT,
          CHARGE_TIME.TRANCHE_DISBURSEMENT
        ].includes(charge.chargeTimeType?.id))
      .reduce((total, charge) => total + money(chargeAmount(charge, { principal: loan, interest, loan })), 0)
  );
  const fees = money(sum('fees') + feesAtDisbursement);
  return {
    installments,
    feesAtDisbursement,
    principal: loan,
    interest,
    fees,
    total: money(loan + interest + fees)
  };
}

export interface UsualPayment {
  /** Null when the payments keep changing. */
  usual: number | null;
  lowest: number;
  highest: number;
  /** Whether only the last payment is different. */
  isSteady: boolean;
}

/** The payment a borrower makes most of the time, and how far the others are from it. */
export function usualPayment(estimate: RepaymentEstimate): UsualPayment {
  const totals = estimate.installments.filter(({ number }) => number > 0).map(({ total }) => total);
  const counts = new Map<number, number>();
  totals.forEach((total) => counts.set(total, (counts.get(total) ?? 0) + 1));
  const [
    usual,
    count
  ] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return {
    usual: count >= totals.length / 2 ? usual : null,
    lowest: Math.min(...totals),
    highest: Math.max(...totals),
    isSteady: totals.slice(0, -1).every((total) => total === usual)
  };
}
