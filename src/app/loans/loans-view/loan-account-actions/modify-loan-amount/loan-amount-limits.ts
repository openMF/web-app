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

/**
 * Rounds to the currency's decimals, so sums such as 0.1 + 0.2 compare the way Fineract compares them.
 * @param value Amount to round.
 * @param decimals Decimal places of the loan currency.
 */
function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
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
  const smallestAmount = round(Math.pow(10, -decimals), decimals);

  const appliedAmount = round(amount(loan.proposedPrincipal ?? loan.approvedPrincipal), decimals);
  const approvedAmount = round(amount(loan.approvedPrincipal ?? loan.proposedPrincipal), decimals);
  const disbursedAmount = round(amount(loan.summary?.totalPrincipal ?? loan.summary?.principalDisbursed), decimals);
  const expectedTrancheAmount = round(
    (loan.disbursementDetails ?? [])
      .filter((tranche) => tranche.actualDisbursementDate == null)
      .reduce((sum, tranche) => sum + amount(tranche.principal), 0),
    decimals
  );
  const committedAmount = round(disbursedAmount + expectedTrancheAmount, decimals);
  const maxApproved = round(maxApprovedAmount(loan, product), decimals);

  return {
    appliedAmount,
    approvedAmount,
    disbursedAmount,
    expectedTrancheAmount,
    availableDisbursementAmount: Math.max(0, round(approvedAmount - committedAmount, decimals)),
    minApprovedAmount: Math.max(committedAmount, smallestAmount),
    maxApprovedAmount: maxApproved,
    // Fineract refuses zero while nothing was disbursed: the loan would have nothing left to pay out.
    minAvailableDisbursementAmount: loan.status?.active ? 0 : smallestAmount,
    maxAvailableDisbursementAmount: Math.max(0, round(maxApproved - committedAmount, decimals))
  };
}
