/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A named part of the interest rate of a loan, managed under Products > Loan Rates. */
export interface LoanRate {
  id: number;
  name: string;
  percentage: number;
  active: boolean;
}

/** Fineract accepts more products in theory, but loans are the only one it supports. */
export const RATE_APPLIES_TO_LOAN = 1;

/** Fineract stores a rate with two decimals and rounds anything longer without an error. */
export const RATE_DECIMALS = 2;

/**
 * Adds up the percentages of the rates. The sum is taken in hundredths, so 0.1 + 0.2 gives 0.3.
 * @param rates Rates chosen for a loan
 */
export function sumRates(rates: LoanRate[]): number {
  const scale = 10 ** RATE_DECIMALS;
  return rates.reduce((total, rate) => total + Math.round(Number(rate.percentage) * scale), 0) / scale;
}

/**
 * Rates the user can choose from: the active ones on offer, plus the ones already saved. A saved rate
 * stays in the list after it is deactivated, so it is not dropped without the user knowing.
 * @param offered Rates offered by the server
 * @param saved Rates already saved on the product or loan
 */
export function selectableRates(
  offered: LoanRate[] | null | undefined,
  saved: LoanRate[] | null | undefined
): LoanRate[] {
  const rates = new Map<number, LoanRate>();
  (offered ?? []).filter((rate) => rate.active).forEach((rate) => rates.set(rate.id, rate));
  (saved ?? []).filter((rate) => !rates.has(rate.id)).forEach((rate) => rates.set(rate.id, rate));
  return [...rates.values()];
}

/**
 * Picks the rates with the given ids, in the order of the options.
 * @param options Rates to pick from
 * @param ids Ids of the chosen rates
 */
export function ratesByIds(options: LoanRate[], ids: number[] | null | undefined): LoanRate[] {
  return options.filter((rate) => (ids ?? []).includes(rate.id));
}
