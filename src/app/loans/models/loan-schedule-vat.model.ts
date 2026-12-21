/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { addDecimal, compareDecimal, toDecimal } from 'app/organization/base-teller/workspace/teller-decimal';
import { RepaymentSchedulePeriod } from './loan-account.model';

export type ScheduleVatStatus = 'RECORDED' | 'PROJECTED' | 'NOT_APPLICABLE' | 'UNAVAILABLE';
export type ScheduleVatCategory = 'ordinaryInterest' | 'fees' | 'lateInterest' | 'otherPenalties';

interface VatCategoryAmounts {
  status: ScheduleVatStatus;
  /** Net amount and VAT as decimal strings after exact JSON parsing. */
  amount?: string | null;
  vat?: string | null;
  vatRate?: string | null;
}

type VatCategories = Partial<Record<ScheduleVatCategory, VatCategoryAmounts>>;

export interface LoanScheduleVatPeriod extends VatCategories {
  installment: number;
  dueDate?: string;
  fromDate?: string;
  completed?: boolean;
  obligationsMetOnDate?: string | null;
  principal?: string;
  nativeTotalDue?: string;
}

export interface LoanScheduleVatBreakdown {
  loanId: number;
  currencyCode: string;
  currencyDigits?: number;
  dataAvailability?: 'COMPLETE' | 'PARTIAL';
  periods: LoanScheduleVatPeriod[];
  totals?: VatCategories & { outsideInstallments?: VatCategoryAmounts };
}

function isoDate(date?: number[]): string | null {
  return date?.map((part) => String(part).padStart(2, '0')).join('-') ?? null;
}

function equalAmount(left: string | number | undefined, right: string | number | undefined): boolean {
  const a = toDecimal(left);
  const b = toDecimal(right);
  return a !== null && b !== null && compareDecimal(a, b) === 0;
}

function grossAmount(category?: VatCategoryAmounts) {
  if (category?.status === 'NOT_APPLICABLE') {
    return toDecimal(0);
  }
  if (category?.status !== 'RECORDED') {
    return null;
  }
  const amount = toDecimal(category.amount);
  const vat = toDecimal(category.vat);
  return amount && vat ? addDecimal(amount, vat) : null;
}

function agreesWithNative(period: RepaymentSchedulePeriod, vat: LoanScheduleVatPeriod): boolean {
  const fees = grossAmount(vat.fees);
  const lateInterest = grossAmount(vat.lateInterest);
  const otherPenalties = grossAmount(vat.otherPenalties);
  const penalties = lateInterest && otherPenalties ? addDecimal(lateInterest, otherPenalties) : null;
  const nativeFees = toDecimal(period.feeChargesDue);
  const nativePenalties = toDecimal(period.penaltyChargesDue);
  return (
    !!vat.dueDate &&
    vat.dueDate === isoDate(period.dueDate) &&
    (!period.fromDate || vat.fromDate === isoDate(period.fromDate)) &&
    vat.completed === Boolean(period.complete) &&
    (vat.obligationsMetOnDate ?? null) === isoDate(period.obligationsMetOnDate) &&
    equalAmount(vat.principal, period.principalDue) &&
    equalAmount(vat.ordinaryInterest?.amount, period.interestOriginalDue) &&
    equalAmount(vat.nativeTotalDue, period.totalDueForPeriod) &&
    // When one charge category is unavailable, the verified category and original due
    // still establish the other category's gross amount by reconciliation.
    !!(fees || penalties) &&
    !!nativeFees &&
    !!nativePenalties &&
    (!fees || compareDecimal(fees, nativeFees) === 0) &&
    (!penalties || compareDecimal(penalties, nativePenalties) === 0)
  );
}

/** Verify the overlapping financial fields before joining the independently loaded schedules. */
export function matchScheduleVat(periods: RepaymentSchedulePeriod[], vatPeriods: LoanScheduleVatPeriod[]) {
  const byInstallment = new Map<number, LoanScheduleVatPeriod>();
  const duplicated = new Set<number>();
  for (const vat of vatPeriods) {
    if (!Number.isInteger(vat?.installment)) {
      continue;
    }
    if (byInstallment.has(vat.installment)) {
      duplicated.add(vat.installment);
    }
    byInstallment.set(vat.installment, vat);
  }
  const matched = new Map<RepaymentSchedulePeriod, LoanScheduleVatPeriod>();
  const nativeInstallments = periods.filter(({ period }) => Number.isInteger(period) && period > 0);
  const nativeNumbers = new Map<number, number>();
  for (const { period } of nativeInstallments) {
    nativeNumbers.set(period, (nativeNumbers.get(period) ?? 0) + 1);
  }
  for (const period of nativeInstallments) {
    const vat = byInstallment.get(period.period);
    if (!vat || duplicated.has(period.period) || nativeNumbers.get(period.period) !== 1) {
      continue;
    }
    if (agreesWithNative(period, vat)) {
      matched.set(period, vat);
    }
  }
  return {
    matched,
    complete: matched.size === nativeInstallments.length && matched.size === vatPeriods.length
  };
}

/** Outside-installment VAT has a separate basis and can be shown only if the native disbursement charges agree. */
export function matchesOutsideCharges(periods: RepaymentSchedulePeriod[], category?: VatCategoryAmounts): boolean {
  const gross = grossAmount(category);
  if (!gross) {
    return false;
  }
  let nativeGross = toDecimal(0);
  for (const period of periods) {
    if (period.period == null && period.principalDisbursed != null) {
      const charge = toDecimal(period.feeChargesDue);
      if (!charge) {
        return false;
      }
      nativeGross = addDecimal(nativeGross, charge);
    }
  }
  return compareDecimal(nativeGross, gross) === 0;
}
