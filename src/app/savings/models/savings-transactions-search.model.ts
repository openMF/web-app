/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SavingsAccountTransaction } from './savings-account-transaction.model';

export type SavingsEntryType = 'credit' | 'debit';

/** One page of `GET /savingsaccounts/{id}/transactions/search`, with its filters. */
export interface SavingsTransactionsSearch {
  /** Zero-based page number. */
  pageIndex: number;
  pageSize: number;
  /** Sort order of the transaction date. The newest transactions come first by default. */
  sortOrder?: 'asc' | 'desc';
  /** Dates as yyyy-MM-dd. */
  fromDate?: string;
  toDate?: string;
  fromAmount?: number;
  toAmount?: number;
  /** Fineract ids of the transaction types to return, see `SAVINGS_TRANSACTION_TYPES`. */
  types?: number[];
  entryType?: SavingsEntryType;
}

export interface SavingsTransactionsPage {
  /** Number of transactions that match the filters, in all pages. */
  total: number;
  content: SavingsAccountTransaction[];
}

export interface SavingsTransactionTypeOption {
  /** Id of Fineract's SavingsAccountTransactionType. */
  id: number;
  /** Key under `labels.catalogs`. */
  label: string;
}

/** Fineract's SavingsAccountTransactionType id for accruals. */
export const ACCRUAL_TRANSACTION_TYPE_ID = 10;

/**
 * Fineract's SavingsAccountTransactionType values. The search only accepts the ids:
 * a name such as WITHDRAWAL matches nothing, without an error.
 */
export const SAVINGS_TRANSACTION_TYPES: SavingsTransactionTypeOption[] = [
  { id: 1, label: 'Deposit' },
  { id: 2, label: 'Withdrawal' },
  { id: 3, label: 'Interest posting' },
  { id: 4, label: 'Withdrawal Fee' },
  { id: 5, label: 'Annual Fee' },
  { id: 6, label: 'Waive Charge' },
  { id: 7, label: 'Pay Charge' },
  { id: 8, label: 'Dividend Payout' },
  { id: ACCRUAL_TRANSACTION_TYPE_ID, label: 'Accrual' },
  { id: 12, label: 'Initiate Transfer' },
  { id: 13, label: 'Approve Transfer' },
  { id: 14, label: 'Withdraw Transfer' },
  { id: 15, label: 'Reject Transfer' },
  { id: 16, label: 'Writtenoff' },
  { id: 17, label: 'Overdraft Interest' },
  { id: 18, label: 'Withhold Tax' },
  { id: 19, label: 'Escheat' },
  { id: 20, label: 'Amount on hold' },
  { id: 21, label: 'Release Amount' }
];
