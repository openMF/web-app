/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface TransactionHistoryTeller {
  id: number;
  tellerId: number;
  code: string;
  name: string;
  officeId: number;
  officeName: string;
}

export interface TransactionHistoryCurrency {
  code: string;
  name: string;
  decimalPlaces: number;
}

export interface TransactionHistoryOption {
  code: string;
  label: string;
}

export interface TransactionHistoryContext {
  tellers: TransactionHistoryTeller[];
  currencies: TransactionHistoryCurrency[];
  statuses: TransactionHistoryOption[];
  types: TransactionHistoryOption[];
  operations: TransactionHistoryOption[];
  concepts: TransactionHistoryOption[];
}

export interface TransactionHistoryFilters {
  fromDate?: string;
  toDate?: string;
  tellerId?: number;
  currencyCode?: string;
  status?: string;
  type?: string;
  operation?: string;
  concept?: string;
  reference?: string;
  offset?: number;
  limit?: number;
  sort?: TransactionHistorySort;
  order?: 'ASC' | 'DESC';
}

export type TransactionHistorySort =
  'transactionDate' | 'operation' | 'inflow' | 'outflow' | 'currencyCode' | 'concept' | 'status' | 'reference';

/**
 * The two cash movements of a purchase or sale of foreign currency. Directions are the teller's: an `INFLOW` enters the
 * drawer. The amounts are in different currencies and must never be added up.
 */
export interface TransactionHistoryForeignCurrency {
  operation: string;
  baseCurrency: string;
  baseAmount: number;
  baseDirection: 'INFLOW' | 'OUTFLOW';
  quoteCurrency: string;
  quoteAmount: number;
  quoteDirection: 'INFLOW' | 'OUTFLOW';
  appliedRate: number;
  /** What the customer stated; the transaction's own reference is its folio. */
  reference?: string | null;
}

/** The API omits null properties, so every nullable field below can also be absent. */
export interface TransactionHistoryItem {
  historyId: string;
  transactionDate: string;
  operation: string;
  inflow?: number | null;
  outflow?: number | null;
  /** Absent when the transaction moved several currencies. */
  currencyCode?: string | null;
  decimalPlaces?: number | null;
  concept: string;
  status: string;
  reference: string;
  tellerId?: number | null;
  clientId?: number | null;
  /** Purchases and sales of foreign currency only; their `inflow` and `outflow` are zero and mean nothing. */
  foreignCurrency?: TransactionHistoryForeignCurrency | null;
}

export interface TransactionHistoryTotals {
  currencyCode: string;
  decimalPlaces: number | null;
  totalInflows: number;
  totalOutflows: number;
  total: number;
}

export interface TransactionHistorySearch {
  items: TransactionHistoryItem[];
  totalFilteredRecords: number;
  offset: number;
  limit: number;
  totalsByCurrency: TransactionHistoryTotals[];
}

export interface TransactionHistoryClient {
  id: number;
  displayName: string;
  identification: string | null;
}

export interface TransactionHistoryCancellation {
  reason: string | null;
  user: string | null;
  date: string | null;
}

export interface TransactionHistoryDetail {
  historyId: string;
  transactionDate: string;
  client?: TransactionHistoryClient | null;
  operation: string;
  concept: string;
  reference: string;
  teller?: TransactionHistoryTeller | null;
  status: string;
  currencyCode?: string | null;
  decimalPlaces?: number | null;
  cashReceived?: number | null;
  checksReceived?: number | null;
  change?: number | null;
  adjustment?: number | null;
  total?: number | null;
  cancellation?: TransactionHistoryCancellation | null;
  foreignCurrency?: TransactionHistoryForeignCurrency | null;
  receiptSupported: boolean;
}

export interface TransactionHistoryDenominationLine {
  currencyCode: string;
  denominationId: string;
  denominationValue: number;
  quantity: number;
  amount: number;
  /** `BANKNOTE` or `COIN`; `IN` or `OUT` on the lines of a reversal; absent when the source stored none. */
  denominationType?: string | null;
}

/** A catalog denomination that was available when the transaction took place. It is not a recorded line. */
export interface TransactionHistoryApplicableDenomination {
  currencyCode: string;
  denominationId: string;
  denominationValue: number;
  denominationType: string;
}

/** What the recorded lines prove about the transaction's physical cash. */
export type TransactionHistoryDenominationStatus = 'COMPLETE' | 'PARTIAL' | 'NOT_RECORDED' | 'NOT_APPLICABLE';

export interface TransactionHistoryDenominations {
  historyId: string;
  operationDenominationsSupported: boolean;
  operationDenominations: TransactionHistoryDenominationLine[];
  changeDenominationsSupported: boolean;
  changeDenominations: TransactionHistoryDenominationLine[];
  /** Cash exchanges and foreign currency trades: the two sides of the transaction. */
  receivedDenominations?: TransactionHistoryDenominationLine[];
  deliveredDenominations?: TransactionHistoryDenominationLine[];
  /** Absent on Savings Plugin versions older than WEB-1721. */
  denominationStatus?: TransactionHistoryDenominationStatus;
  applicableDenominations?: TransactionHistoryApplicableDenomination[];
}

export interface TransactionHistoryReceipt {
  historyId: string;
  sourceType: string;
  sourceId: number;
  receipt: unknown;
}

export interface TransactionHistoryReport {
  generatedAt: string;
  items: TransactionHistoryItem[];
  totalFilteredRecords: number;
  totalsByCurrency: TransactionHistoryTotals[];
}
