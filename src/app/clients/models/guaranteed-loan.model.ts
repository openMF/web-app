/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** One row of `GET /clients/{id}/obligeedetails`: savings the client pledged for the loan of a borrower. */
export interface ObligeeDetails {
  displayName: string;
  /** Account number of the loan. The answer has neither the loan id nor its currency. */
  accountNumber: string;
  loanAmount: number;
  guaranteeAmount: number;
  amountReleased: number;
  amountTransferred: number;
}

/** The loan fields that the obligee details leave out. */
export interface GuaranteedLoanAccount {
  id: number;
  accountNo: string;
  status?: { value?: string };
  currency?: { code?: string };
}

/** A pledge with its loan. The loan is missing when the user may not read it. */
export interface GuaranteedLoan extends ObligeeDetails {
  loan?: GuaranteedLoanAccount;
}
