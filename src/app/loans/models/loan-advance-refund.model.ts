/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/** Name of the loan action that gives back money paid ahead of schedule. */
export const REFUND_ADVANCE_PAYMENT_ACTION = 'Refund Advance Payment';

/** Permission to pay the refund out as cash. */
export const REFUND_BY_CASH_PERMISSION = 'REFUNDBYCASH_LOAN';

/** Permission to pay the refund into a savings account. */
export const REFUND_BY_TRANSFER_PERMISSION = 'REFUNDBYTRANSFER_ACCOUNTTRANSFER';

/** How the refund reaches the client. */
export type AdvanceRefundMethod = 'cash' | 'transfer';

/** The parts of the loan the refund is based on, read with all associations. */
export interface AdvanceRefundLoan {
  id: number;
  accountNo?: string;
  /** Missing on a loan of a group, which has no client to transfer the refund to. */
  clientId?: number | null;
  clientOfficeId?: number | null;
  currency?: Currency;
  paidInAdvance?: { paidInAdvance?: number | null } | null;
  summary?: { totalOutstanding?: number | null } | null;
  isInterestRecalculationEnabled?: boolean;
  chargedOff?: boolean;
  timeline?: { chargedOffOnDate?: number[] | string | null } | null;
  transactions?: AdvanceRefundTransaction[] | null;
}

/** The parts of a loan transaction that limit the refund date. */
export interface AdvanceRefundTransaction {
  type?: { id?: number } | null;
  date?: number[] | string | null;
  amount?: number | null;
  manuallyReversed?: boolean;
  reversed?: boolean;
}

/** A savings account as `GET /clients/{clientId}/accounts` lists it. */
export interface AdvanceRefundSavingsAccount {
  id: number;
  accountNo: string;
  productName?: string;
  status?: { active?: boolean } | null;
  subStatus?: { block?: boolean; blockCredit?: boolean } | null;
  currency?: { code?: string } | null;
  depositType?: { id?: number } | null;
}

/** Data the action resolver loads for the Refund Advance Payment page. */
export interface AdvanceRefundData {
  /** `null` for a Working Capital loan, which has no advance payment refund. */
  loan: AdvanceRefundLoan | null;
  /** `null` when the accounts could not be read, so the page does not claim there are none. */
  savingsAccounts: AdvanceRefundSavingsAccount[] | null;
}
