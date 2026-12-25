/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Name of the loan action that changes the approved amount. */
export const MODIFY_APPROVED_AMOUNT_ACTION = 'Modify Approved Amount';

/** Name of the loan action that changes the available disbursement amount. */
export const MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION = 'Modify Available Disbursement Amount';

/** One change of a loan's approved amount, as `GET /loans/{loanId}/approved-amount` returns it. */
export interface LoanApprovedAmountHistory {
  loanId: number;
  externalLoanId?: string | null;
  newApprovedAmount: number;
  oldApprovedAmount: number;
  /** ISO date-time of the change. */
  dateOfChange: string;
}

/** Which amount the Modify Loan Amount action changes. */
export type LoanAmountModification = 'approvedAmount' | 'availableDisbursementAmount';

/** The parts of the loan the limits are computed from. */
export interface LoanAmountLimitsLoan {
  proposedPrincipal?: number | null;
  approvedPrincipal?: number | null;
  status?: { active?: boolean; waitingForDisbursal?: boolean } | null;
  currency?: { decimalPlaces?: number | null } | null;
  summary?: { totalPrincipal?: number | null; principalDisbursed?: number | null } | null;
  disbursementDetails?: { principal?: number | null; actualDisbursementDate?: unknown }[] | null;
}

/** The over-applied settings of the loan's product. */
export interface LoanAmountLimitsProduct {
  allowApprovedDisbursedAmountsOverApplied?: boolean | null;
  overAppliedCalculationType?: string | null;
  overAppliedNumber?: number | null;
}

/** Amounts shown on the Modify Loan Amount page, and the limits Fineract applies to each change. */
export interface LoanAmountLimits {
  /** Amount the client applied for. */
  appliedAmount: number;
  /** Current approved amount. */
  approvedAmount: number;
  /** Principal already disbursed (with capitalized income). */
  disbursedAmount: number;
  /** Principal of the tranches that are planned but not disbursed yet. */
  expectedTrancheAmount: number;
  /** Approved amount not yet disbursed or planned in a tranche. */
  availableDisbursementAmount: number;
  /** Lowest approved amount Fineract accepts. */
  minApprovedAmount: number;
  /** Highest approved amount Fineract accepts: the applied amount, or the over-applied limit of the product. */
  maxApprovedAmount: number;
  /** Lowest available disbursement amount Fineract accepts: zero only once something was disbursed. */
  minAvailableDisbursementAmount: number;
  /** Highest available disbursement amount Fineract accepts. */
  maxAvailableDisbursementAmount: number;
}
