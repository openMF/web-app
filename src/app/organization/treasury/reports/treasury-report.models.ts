/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DayFigures, DaySummary, ExactDecimal } from '../treasury.models';

/** Everything the report endpoints can filter by. The list, its summary and the spreadsheet share them. */
export const REPORT_FILTERS = [
  'fromDate',
  'toDate',
  'report',
  'reference',
  'externalReference',
  'folio',
  'transactionType',
  'classification',
  'channel',
  'direction',
  'currencyCode',
  'officeId',
  'authorizationStatus',
  'processingStatus',
  'reconciliationStatus'
] as const;

export type ReportFilter = (typeof REPORT_FILTERS)[number];
export type ReportQuery = Partial<Record<ReportFilter, string>>;

/** What the backend accepts as a filter, its limits, and what this user may see. */
export interface ReportOptions {
  businessDate: string;
  reports: string[];
  classifications: string[];
  transactionTypes: string[];
  channels: string[];
  directions: string[];
  authorizationStatuses: string[];
  processingStatuses: string[];
  reconciliationStatuses: string[];
  currencies: string[];
  offices: { id: number; name: string }[];
  worksheets: string[];
  orderBy: string[];
  maximumDays: number;
  maximumPage: number;
  maximumExportedTransactions: number;
  canExport: boolean;
  canReadClients: boolean;
  canReadInstitution: boolean;
}

/** Transactions of one currency, owner and direction. Every transaction is in exactly one total. */
export interface ReportTotal {
  currencyCode: string;
  classification: string;
  direction: string;
  transactions: number;
  amount: ExactDecimal;
}

/** A view of the same transactions. One transaction can be in several figures, so they never add up. */
export interface ReportFigure {
  metric: string;
  transactions: number;
  amounts: Omit<ReportTotal, 'direction'>[];
}

export interface BankRecords {
  records: number;
  amounts: { currencyCode: string; records: number; amount: ExactDecimal }[];
}

export interface ReportSummary {
  fromDate: string;
  toDate: string;
  generatedAt: string;
  transactions: number;
  totals: ReportTotal[];
  figures: ReportFigure[];
  discardedDrafts: number;
  /** Still open, whatever the period and the other filters; `null` when it is not known. */
  unmatchedBankRecords: BankRecords | null;
  unmatchedStatements: number | null;
  /** Why a number is `null`. */
  unavailable: string[];
}

export interface ReportTransaction {
  id: number;
  reference: string;
  externalReference: string | null;
  trackingReference: string | null;
  businessDate: string;
  transactionType: string;
  classification: string;
  officeId: number;
  officeName: string;
  channel: string;
  direction: string;
  executionMode: string;
  currencyCode: string;
  amount: ExactDecimal;
  authorizationStatus: string;
  processingStatus: string;
  reconciliationStatus: string;
  batchReference: string | null;
  clientId: number | null;
  loanId: number | null;
  accessoryFolio: string | null;
  recordedAt: string;
  /** Customer, loan and folio were withheld, because this user may not read clients. */
  masked: boolean;
}

export interface ReportFile {
  content: Blob;
  name: string;
}

/** How a business date stands at this moment, next to what its end of day wrote down. */
export interface DayReport {
  businessDate: string;
  /** `null` while treasury is not configured. */
  status: string | null;
  conditions: string[];
  figures: DayFigures | null;
  recorded: DaySummary | null;
  movements: ReportSummary;
  earlier: {
    oldestBusinessDate: string | null;
    transactions: number;
    totals: ReportTotal[];
    figures: ReportFigure[];
  };
}
