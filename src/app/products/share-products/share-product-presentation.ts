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

/** The price of a share from a date on. */
export interface ShareMarketPrice {
  id?: number;
  fromDate?: string | number[];
  shareValue?: number;
}

/** A charge that applies to the accounts of a share product. */
export interface ShareProductCharge {
  id: number;
  name: string;
  amount?: number;
  currency?: { code?: string };
  chargeCalculationType?: EnumOption;
  chargeTimeType?: EnumOption;
}

/** The fields of a share product that the list shows. */
export interface ShareProduct {
  id: number;
  name: string;
  shortName?: string;
  description?: string;
  currency?: { code?: string; name?: string };
  totalShares?: number;
  totalSharesIssued?: number;
  unitPrice?: number;
  shareCapital?: number;
  minimumShares?: number;
  nominalShares?: number;
  maximumShares?: number;
  allowDividendCalculationForInactiveClients?: boolean;
  lockinPeriod?: number;
  lockPeriodTypeEnum?: EnumOption;
  minimumActivePeriod?: number;
  minimumActivePeriodForDividendsTypeEnum?: EnumOption;
  accountingRule?: EnumOption;
  /** Only the product itself returns these, not the list. */
  marketPrice?: ShareMarketPrice[];
  charges?: ShareProductCharge[];
}

/** Value of the filters that shows every product. */
export const ALL = 'ALL';

/** Which products are shown, by whether shares are locked in and whether inactive clients get dividends. */
export type ShareProductFeatureFilter = 'ALL' | 'LOCK_IN' | 'INACTIVE_DIVIDENDS';

export const SHARE_PRODUCT_FEATURE_LABELS: Record<ShareProductFeatureFilter, string> = {
  ALL: 'labels.text.All',
  LOCK_IN: 'labels.inputs.Lock-in Period',
  INACTIVE_DIVIDENDS: 'labels.inputs.Allow dividends for inactive clients'
};

/** Accounting rules of share products, by the ID that Fineract gives them. */
const ACCOUNTING_RULE_LABELS: Record<number, string> = {
  1: 'labels.accounting.NONE',
  2: 'labels.accounting.Cash'
};

/** ID of the calculation type of charges with a fixed amount. The others are percentages. */
const FLAT_CHARGE_ID = 1;

/** Labels for a single day, week, month or year. */
const SINGLE_PERIOD_LABELS: Record<string, string> = {
  days: 'labels.buttons.Day',
  weeks: 'labels.buttons.Week',
  months: 'labels.buttons.Month',
  years: 'labels.buttons.Year'
};

/** Rough length in days of the period types, by ID, to sort periods of different units. */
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
export function hasFeature(product: ShareProduct, feature: ShareProductFeatureFilter): boolean {
  switch (feature) {
    case 'LOCK_IN':
      return !!product.lockinPeriod;
    case 'INACTIVE_DIVIDENDS':
      return !!product.allowDividendCalculationForInactiveClients;
    default:
      return true;
  }
}

/**
 * Label of the accounting rule of a product, or null when it is not a known one.
 * @param product The product.
 */
export function accountingRuleLabel(product: ShareProduct): string | null {
  return ACCOUNTING_RULE_LABELS[product.accountingRule?.id] ?? null;
}

/**
 * Whether a charge is a fixed amount, rather than a percentage.
 * @param charge The charge.
 */
export function isFlatCharge(charge: ShareProductCharge): boolean {
  return (charge.chargeCalculationType?.id ?? FLAT_CHARGE_ID) === FLAT_CHARGE_ID;
}

/**
 * Label of a period when there is one of it, such as "Month" for "Months", or null when there isn't one.
 * @param period The period, as Fineract names it.
 */
export function singlePeriodLabel(period: string): string | null {
  return SINGLE_PERIOD_LABELS[period.toLowerCase()] ?? null;
}

/**
 * Rough length of a period in days, to sort by. Products without the period come first.
 * @param count Number of periods.
 * @param type Type of the periods.
 */
export function periodDays(count: number | null | undefined, type: EnumOption | null | undefined): number {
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
