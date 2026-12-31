/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A value of a Fineract option list, such as a period type. */
export interface EnumOption {
  id: number;
  code?: string;
  value: string;
}

/** One row of an interest rate chart: the rate for a range of terms and, optionally, of amounts. */
export interface InterestRateChartSlab {
  id?: number;
  description?: string;
  periodType?: EnumOption;
  fromPeriod?: number;
  toPeriod?: number;
  amountRangeFrom?: number;
  amountRangeTo?: number;
  annualInterestRate?: number;
}

/** The interest rate chart in force for a product. */
export interface InterestRateChart {
  id: number;
  name?: string;
  description?: string;
  fromDate?: string | number[];
  endDate?: string | number[];
  chartSlabs?: InterestRateChartSlab[];
}

/** The fields of a recurring deposit product that the list shows. */
export interface RecurringDepositProduct {
  id: number;
  name: string;
  shortName?: string;
  description?: string;
  currency?: { code?: string; name?: string };
  depositAmount?: number;
  minDepositAmount?: number;
  maxDepositAmount?: number;
  minDepositTerm?: number;
  minDepositTermType?: EnumOption;
  maxDepositTerm?: number;
  maxDepositTermType?: EnumOption;
  inMultiplesOfDepositTerm?: number;
  inMultiplesOfDepositTermType?: EnumOption;
  isMandatoryDeposit?: boolean;
  allowWithdrawal?: boolean;
  adjustAdvanceTowardsFuturePayments?: boolean;
  lockinPeriodFrequency?: number;
  lockinPeriodFrequencyType?: EnumOption;
  preClosurePenalApplicable?: boolean;
  preClosurePenalInterest?: number;
  preClosurePenalInterestOnType?: EnumOption;
  interestCompoundingPeriodType?: EnumOption;
  interestPostingPeriodType?: EnumOption;
  interestCalculationType?: EnumOption;
  interestCalculationDaysInYearType?: EnumOption;
  withHoldTax?: boolean;
  taxGroup?: { name?: string };
  accountingRule?: EnumOption;
  activeChart?: InterestRateChart;
}

/** Value of the filters that shows every product. */
export const ALL = 'ALL';

/** Which products are shown, by how deposits are made into their accounts and whether money can be taken out. */
export type RecurringDepositFeatureFilter = 'ALL' | 'MANDATORY' | 'VOLUNTARY' | 'WITHDRAWALS';

export const RECURRING_DEPOSIT_FEATURE_LABELS: Record<RecurringDepositFeatureFilter, string> = {
  ALL: 'labels.text.All',
  MANDATORY: 'labels.text.Mandatory',
  VOLUNTARY: 'labels.text.Voluntary',
  WITHDRAWALS: 'labels.inputs.Allow Withdrawals'
};

/** Accounting rules of savings and deposit products, by the ID that Fineract gives them. */
const ACCOUNTING_RULE_LABELS: Record<number, string> = {
  1: 'labels.accounting.NONE',
  2: 'labels.accounting.Cash',
  3: 'labels.accounting.Accrual (periodic)',
  4: 'labels.accounting.Accrual (upfront)'
};

/** Labels for a single day, week, month or year. */
const SINGLE_PERIOD_LABELS: Record<string, string> = {
  days: 'labels.buttons.Day',
  weeks: 'labels.buttons.Week',
  months: 'labels.buttons.Month',
  years: 'labels.buttons.Year'
};

/** Rough length in days of the deposit period types, by ID, to sort terms of different units. */
const PERIOD_TYPE_DAYS: Record<number, number> = {
  0: 1,
  1: 7,
  2: 30,
  3: 365
};

/**
 * Whether a product matches a feature filter.
 * @param product The product.
 * @param feature The filter.
 */
export function hasFeature(product: RecurringDepositProduct, feature: RecurringDepositFeatureFilter): boolean {
  switch (feature) {
    case 'MANDATORY':
      return !!product.isMandatoryDeposit;
    case 'VOLUNTARY':
      return !product.isMandatoryDeposit;
    case 'WITHDRAWALS':
      return !!product.allowWithdrawal;
    default:
      return true;
  }
}

/**
 * Label of how deposits are made into accounts of a product: each one when it is due, or whenever the client wants.
 * @param product The product.
 */
export function depositTypeLabel(product: RecurringDepositProduct): string {
  return product.isMandatoryDeposit ? 'labels.text.Mandatory' : 'labels.text.Voluntary';
}

/**
 * Label of the accounting rule of a product, or null when it is not a known one.
 * @param product The product.
 */
export function accountingRuleLabel(product: RecurringDepositProduct): string | null {
  return ACCOUNTING_RULE_LABELS[product.accountingRule?.id] ?? null;
}

/**
 * Label of a period when there is one of it, such as "Month" for "Months", or null when there isn't one.
 * @param period The period, as Fineract names it.
 */
export function singlePeriodLabel(period: string): string | null {
  return SINGLE_PERIOD_LABELS[period.toLowerCase()] ?? null;
}

/**
 * Rough length of a term in days, to sort by. Products without the term come first.
 * @param count Number of periods.
 * @param type Type of the periods.
 */
export function termDays(count: number | null | undefined, type: EnumOption | null | undefined): number {
  if (!count) {
    return 0;
  }
  return count * (PERIOD_TYPE_DAYS[type?.id] ?? 1);
}

/**
 * Whether every word of the search is in the text.
 * @param text The text to look in.
 * @param search The search, as typed.
 */
export function matchesSearch(text: string, search: string): boolean {
  const lowerCaseText = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerCaseText.includes(word));
}
