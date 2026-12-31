/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { LOAN_PRODUCT_TYPE, LoanProduct, LoanProductType } from './models/loan-product.model';

/** Value of the filters that shows every product. */
export const ALL = 'ALL';

/** Which products are shown, by whether new loans can use them. */
export type LoanProductStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

export const LOAN_PRODUCT_STATUS_LABELS: Record<LoanProductStatusFilter, string> = {
  ALL: 'labels.text.All',
  ACTIVE: 'labels.inputs.Active',
  INACTIVE: 'labels.catalogs.Inactive'
};

export const LOAN_PRODUCT_TYPE_ICONS: Record<LoanProductType, IconProp> = {
  [LOAN_PRODUCT_TYPE.LOAN]: 'hand-holding-usd',
  [LOAN_PRODUCT_TYPE.WORKING_CAPITAL]: 'briefcase'
};

/** Accounting rules, by the ID that Fineract gives them. Working capital products use names as IDs. */
const ACCOUNTING_RULE_LABELS: Record<string, string> = {
  1: 'labels.accounting.NONE',
  2: 'labels.accounting.Cash',
  3: 'labels.accounting.Accrual (periodic)',
  4: 'labels.accounting.Accrual (upfront)',
  NONE: 'labels.accounting.NONE',
  CASH_BASED: 'labels.accounting.CASH_BASED',
  ACC_DEF_REV_AM: 'labels.accounting.ACC_DEF_REV_AM'
};

/** Labels for a single day, week, month or year. */
const SINGLE_PERIOD_LABELS: Record<string, string> = {
  days: 'labels.buttons.Day',
  weeks: 'labels.buttons.Week',
  months: 'labels.buttons.Month',
  years: 'labels.buttons.Year'
};

/**
 * Whether a product is active. Fineract makes it inactive once its expiry date has passed.
 * @param product The product.
 */
export function loanProductStatus(product: LoanProduct): 'ACTIVE' | 'INACTIVE' {
  return product.status === 'loanProduct.active' ? 'ACTIVE' : 'INACTIVE';
}

/**
 * Label of the accounting rule of a product, or null when it is not a known one.
 * @param product The product.
 */
export function accountingRuleLabel(product: LoanProduct): string | null {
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
 * Time of a date, to sort by. Products without the date come first.
 * @param date A date, as `[year, month, day]` or text.
 */
export function dateTime(date: string | number[] | null | undefined): number {
  if (!date) {
    return 0;
  }
  const time = Array.isArray(date) ? new Date(date[0], date[1] - 1, date[2]).getTime() : new Date(date).getTime();
  return Number.isNaN(time) ? 0 : time;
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
