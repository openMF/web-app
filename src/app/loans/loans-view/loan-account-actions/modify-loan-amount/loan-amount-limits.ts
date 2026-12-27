/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  LoanAmountLimits,
  LoanAmountLimitsLoan,
  LoanAmountLimitsProduct
} from 'app/loans/models/loan-approved-amount.model';

/** Number of decimals amounts are rounded to when the loan does not say. */
const DEFAULT_DECIMAL_PLACES = 2;

function amount(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Relative distance, in units of `Number.EPSILON`, within which a scaled amount counts as floating-point error. */
const FLOATING_POINT_TOLERANCE = 4;

/**
 * Rounds to the currency's decimals with the given rounding function. A scaled amount that only
 * misses a whole or half unit by floating-point error is snapped to it first, so 1.005 rounds up to
 * 1.01 and 1.1 does not round down to 1.09, while every other digit of the amount is kept.
 * @param value Amount to round.
 * @param decimals Decimal places of the loan currency.
 * @param roundScaled Function rounding the scaled amount to a whole number.
 */
function roundWith(value: number, decimals: number, roundScaled: (scaled: number) => number): number {
  const factor = Math.pow(10, decimals);
  const raw = value * factor;
  const nearestHalf = Math.round(raw * 2) / 2;
  const tolerance = FLOATING_POINT_TOLERANCE * Number.EPSILON * Math.max(1, Math.abs(raw));
  const scaled = Math.abs(raw - nearestHalf) <= tolerance ? nearestHalf : raw;
  // Adding zero turns -0 into 0.
  return roundScaled(scaled) / factor + 0;
}

/**
 * Rounds to the nearest amount of the currency, halves away from zero as the currency pipe shows
 * them, so sums such as 0.1 + 0.2 compare the way Fineract compares them and the amount sent is
 * the amount shown.
 * @param value Amount to round.
 * @param decimals Decimal places of the loan currency.
 */
export function roundAmount(value: number, decimals: number): number {
  return roundWith(value, decimals, (scaled) => Math.sign(scaled) * Math.round(Math.abs(scaled)));
}

/**
 * Rounds a maximum down to the currency's decimals: Fineract compares against the unrounded limit,
 * so rounding 399.996 up to 400.00 would offer an amount it refuses.
 * @param value Maximum to round.
 * @param decimals Decimal places of the loan currency.
 */
function roundDown(value: number, decimals: number): number {
  return roundWith(value, decimals, Math.floor);
}

/**
 * Rounds a minimum up to the currency's decimals, so the lowest amount offered is never below the limit.
 * @param value Minimum to round.
 * @param decimals Decimal places of the loan currency.
 */
function roundUp(value: number, decimals: number): number {
  return roundWith(value, decimals, Math.ceil);
}

/**
 * Adds amounts with compensated (Neumaier) summation, so the floating-point error of each addition is
 * carried along instead of building up. A plain sum of 36 tranches of 100.01 ends up so far above
 * 3600.36 that rounding it up gives 3600.37; this sum stays within the error of the amounts themselves.
 * @param values Amounts to add.
 */
function sumAmounts(values: number[]): number {
  let sum = 0;
  let compensation = 0;
  for (const value of values) {
    const next = sum + value;
    compensation += Math.abs(sum) >= Math.abs(value) ? sum - next + value : value - next + sum;
    sum = next;
  }
  return sum + compensation;
}

/**
 * Highest approved amount Fineract accepts, as `LoanApplicationValidator.getOverAppliedMax` computes it.
 *
 * Without over-applied amounts, the approved amount cannot exceed the applied amount. With them, the
 * applied amount is raised by the product's percentage or fixed amount. Fineract takes the applied
 * amount as the base, also after earlier approved amount changes.
 * @param loan Loan the amount is changed on.
 * @param product Product of the loan.
 */
export function maxApprovedAmount(loan: LoanAmountLimitsLoan, product: LoanAmountLimitsProduct | null): number {
  const applied = amount(loan.proposedPrincipal ?? loan.approvedPrincipal);
  const overAppliedNumber = product?.overAppliedNumber;
  if (
    !product?.allowApprovedDisbursedAmountsOverApplied ||
    !product.overAppliedCalculationType ||
    overAppliedNumber == null
  ) {
    return applied;
  }
  if (product.overAppliedCalculationType === 'percentage') {
    return applied * (1 + overAppliedNumber / 100);
  }
  return applied + overAppliedNumber;
}

/**
 * Computes the amounts of a loan and the limits Fineract applies when its approved amount or its
 * available disbursement amount changes (`LoanApprovedAmountValidatorImpl`).
 * @param loan Loan the amount is changed on, read with the `multiDisburseDetails` association.
 * @param product Product of the loan, for its over-applied settings.
 */
export function computeLoanAmountLimits(
  loan: LoanAmountLimitsLoan,
  product: LoanAmountLimitsProduct | null
): LoanAmountLimits {
  const decimals = loan.currency?.decimalPlaces ?? DEFAULT_DECIMAL_PLACES;
  const smallestAmount = roundAmount(Math.pow(10, -decimals), decimals);

  const appliedAmount = roundAmount(amount(loan.proposedPrincipal ?? loan.approvedPrincipal), decimals);
  const approvedAmount = roundAmount(amount(loan.approvedPrincipal ?? loan.proposedPrincipal), decimals);
  const rawDisbursedAmount = amount(loan.summary?.totalPrincipal ?? loan.summary?.principalDisbursed);
  const rawTrancheAmounts = (loan.disbursementDetails ?? [])
    .filter((tranche) => tranche.actualDisbursementDate == null)
    .map((tranche) => amount(tranche.principal));
  const rawExpectedTrancheAmount = sumAmounts(rawTrancheAmounts);
  const disbursedAmount = roundAmount(rawDisbursedAmount, decimals);
  const expectedTrancheAmount = roundAmount(rawExpectedTrancheAmount, decimals);
  const committedAmount = roundAmount(disbursedAmount + expectedTrancheAmount, decimals);
  const maxApproved = roundDown(maxApprovedAmount(loan, product), decimals);

  return {
    appliedAmount,
    approvedAmount,
    disbursedAmount,
    expectedTrancheAmount,
    availableDisbursementAmount: Math.max(0, roundAmount(approvedAmount - committedAmount, decimals)),
    // Rounded up from the unrounded amounts, so a fraction of a unit below them is never offered.
    // Summed without building up floating-point error, which rounding up would turn into an extra unit.
    minApprovedAmount: Math.max(
      roundUp(
        sumAmounts([
          rawDisbursedAmount,
          ...rawTrancheAmounts
        ]),
        decimals
      ),
      smallestAmount
    ),
    maxApprovedAmount: maxApproved,
    // Fineract refuses zero while nothing was disbursed: the loan would have nothing left to pay out.
    minAvailableDisbursementAmount: loan.status?.active ? 0 : smallestAmount,
    // Both amounts are already whole cents (`maxApproved` rounded down), so the difference only needs its
    // floating-point error removed: rounding it down again could drop a cent (5444.65 - 4979.52 = 465.1299…).
    maxAvailableDisbursementAmount: Math.max(0, roundAmount(maxApproved - committedAmount, decimals))
  };
}
