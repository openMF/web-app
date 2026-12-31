/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Fineract's id for money put on hold; the other type, release, is 2. */
const HOLD_TYPE_ID = 1;

/** One hold or release of savings that guarantee a loan. The loan is missing when it can no longer be found. */
export interface OnHoldFund {
  id: number;
  amount: number;
  transactionType: { id: number; code?: string; value?: string };
  transactionDate: number[];
  reversed: boolean;
  loanId?: number;
  loanAccountNo?: string;
  loanClientName?: string;
}

/** One page of `GET /savingsaccounts/{id}/onholdtransactions`. */
export interface OnHoldFundsPage {
  /** Number of holds and releases in all pages. */
  totalFilteredRecords: number;
  pageItems: OnHoldFund[];
}

/** Key under `labels.catalogs` for the type of a row. */
export function onHoldFundTypeLabel(fund: OnHoldFund): string {
  return fund.transactionType.id === HOLD_TYPE_ID ? 'Hold' : 'Release';
}
