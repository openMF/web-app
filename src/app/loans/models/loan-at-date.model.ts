/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/**
 * A loan as it was on a past date, from `GET /loans/at-date/{loanId}`.
 *
 * Only the figures the web app reads are listed. The answer also has a `status`, which is the status
 * the loan has today and not the one it had on the date, so it must not be shown as historical.
 */
export interface LoanAtDate {
  id: number;
  principal?: { principalOutstanding?: number } | null;
  interest?: { interestOutstanding?: number } | null;
  fee?: { feeChargesOutstanding?: number } | null;
  penalty?: { penaltyChargesOutstanding?: number } | null;
  total?: { totalOutstanding?: number } | null;
  arrears?: {
    totalOverdue?: number;
    /** Left out when nothing was overdue. */
    overDueSince?: string | number[];
  } | null;
}

/** Current balances in the `summary` of the loan account details. */
export interface LoanBalanceSummary {
  principalOutstanding?: number;
  interestOutstanding?: number;
  feeChargesOutstanding?: number;
  penaltyChargesOutstanding?: number;
  totalOutstanding?: number;
  totalOverdue?: number;
  overdueSinceDate?: string | number[] | null;
}

/** What the Balance on Date tab reads from the loan account details. */
export interface BalanceOnDateLoan {
  id: number;
  currency?: Currency;
  timeline?: { actualDisbursementDate?: string | number[] | null } | null;
}

/** One line of the comparison: the value on the chosen date next to the value today. */
export interface LoanBalanceRow {
  /** Key of the label under `labels.inputs`. */
  label: string;
  type: 'amount' | 'date';
  onDate: number | string | number[] | null;
  today: number | string | number[] | null;
  isTotal?: boolean;
}

/**
 * Pairs the outstanding balances and arrears of a past date with the ones of today.
 * A figure Fineract did not send stays `null`, so it is not shown as zero.
 */
export function compareLoanBalances(
  atDate: LoanAtDate,
  summary: LoanBalanceSummary | null | undefined
): LoanBalanceRow[] {
  return [
    {
      label: 'Principal',
      type: 'amount',
      onDate: atDate.principal?.principalOutstanding ?? null,
      today: summary?.principalOutstanding ?? null
    },
    {
      label: 'Interest',
      type: 'amount',
      onDate: atDate.interest?.interestOutstanding ?? null,
      today: summary?.interestOutstanding ?? null
    },
    {
      label: 'Fees',
      type: 'amount',
      onDate: atDate.fee?.feeChargesOutstanding ?? null,
      today: summary?.feeChargesOutstanding ?? null
    },
    {
      label: 'Penalties',
      type: 'amount',
      onDate: atDate.penalty?.penaltyChargesOutstanding ?? null,
      today: summary?.penaltyChargesOutstanding ?? null
    },
    {
      label: 'Total Outstanding',
      type: 'amount',
      isTotal: true,
      onDate: atDate.total?.totalOutstanding ?? null,
      today: summary?.totalOutstanding ?? null
    },
    {
      label: 'In Arrears',
      type: 'amount',
      onDate: atDate.arrears?.totalOverdue ?? null,
      today: summary?.totalOverdue ?? null
    },
    {
      label: 'Arrears Since',
      type: 'date',
      onDate: atDate.arrears?.overDueSince ?? null,
      today: summary?.overdueSinceDate ?? null
    }
  ];
}
