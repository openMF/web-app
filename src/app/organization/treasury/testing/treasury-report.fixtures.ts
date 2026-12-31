/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuditEntry, AuditOptions } from '../audit/treasury-audit.models';
import { DayReport, ReportOptions, ReportSummary, ReportTransaction } from '../reports/treasury-report.models';

/**
 * Answers of the report and audit endpoints as savings-plugin sends them, shortened. Amounts are
 * numbers here, as in the JSON: only the service turns them into text.
 */
type Sent<T> = T extends string | number | boolean | null | undefined
  ? T
  : { [K in keyof T]: K extends 'amount' ? number : Sent<T[K]> };

export const REPORT_OPTIONS: ReportOptions = {
  businessDate: '2026-12-28',
  reports: [
    'REFERENCED_DEPOSITS',
    'CUSTOMER_WITHDRAWALS',
    'CREDIT_DISBURSEMENTS',
    'OPERATING_INCOME',
    'OPERATING_EXPENSES',
    'SUPPLIER_AND_SERVICE_PAYMENTS',
    'INTERNAL_MOVEMENTS',
    'CREDIT_ACCESSORIES',
    'STP_INCOMING',
    'STP_OUTGOING',
    'BANORTE_HOST_TO_HOST'
  ],
  classifications: [
    'CUSTOMER',
    'CREDIT_ACCESSORY',
    'ENTITY',
    'UNCLASSIFIED'
  ],
  transactionTypes: [
    'REFERENCED_DEPOSIT',
    'SUPPLIER_PAYMENT'
  ],
  channels: [
    'BANORTE',
    'STP',
    'INTERNAL'
  ],
  directions: [
    'INCOMING',
    'OUTGOING'
  ],
  authorizationStatuses: [
    'UNSUBMITTED',
    'AUTHORIZED'
  ],
  processingStatuses: [
    'DRAFT',
    'SETTLED',
    'CANCELLED'
  ],
  reconciliationStatuses: [
    'PENDING',
    'RECONCILED'
  ],
  currencies: [
    'MXN',
    'USD'
  ],
  offices: [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'North' }
  ],
  worksheets: [
    'Withdrawals',
    'Income',
    'Services',
    'Credit Accessories',
    'STP',
    'Other Movements',
    'Discrepancies'
  ],
  orderBy: [
    'amount',
    'authorizationStatus',
    'businessDate',
    'channel',
    'classification',
    'currencyCode',
    'direction',
    'processingStatus',
    'reconciliationStatus',
    'recordedAt',
    'reference',
    'transactionType'
  ],
  maximumDays: 366,
  maximumPage: 200,
  maximumExportedTransactions: 50000,
  canExport: true,
  canReadClients: true,
  canReadInstitution: true
};

export const REPORT_SUMMARY: Sent<ReportSummary> = {
  fromDate: '2026-12-01',
  toDate: '2026-12-28',
  generatedAt: '2026-12-28T12:30:00Z',
  transactions: 4,
  totals: [
    { currencyCode: 'MXN', classification: 'CUSTOMER', direction: 'INCOMING', transactions: 1, amount: 50.25 },
    { currencyCode: 'MXN', classification: 'ENTITY', direction: 'OUTGOING', transactions: 2, amount: 60 },
    { currencyCode: 'USD', classification: 'CUSTOMER', direction: 'OUTGOING', transactions: 1, amount: 7.25 }
  ],
  figures: [
    {
      metric: 'INCOMING',
      transactions: 1,
      amounts: [{ currencyCode: 'MXN', classification: 'CUSTOMER', transactions: 1, amount: 50.25 }]
    },
    {
      metric: 'SETTLED',
      transactions: 1,
      amounts: [{ currencyCode: 'MXN', classification: 'CUSTOMER', transactions: 1, amount: 50.25 }]
    },
    { metric: 'UNCERTAIN', transactions: 0, amounts: [] }
  ],
  discardedDrafts: 2,
  unmatchedBankRecords: { records: 3, amounts: [{ currencyCode: 'MXN', records: 2, amount: 12.5 }] },
  unmatchedStatements: null,
  unavailable: ['STATEMENT_LINES_NOT_COUNTED']
};

export const REPORT_ROW: Sent<ReportTransaction> = {
  id: 12,
  reference: 'TRX-20261228-000012',
  externalReference: 'BNK-77',
  trackingReference: 'TRACK-9',
  businessDate: '2026-12-28',
  transactionType: 'SUPPLIER_PAYMENT',
  classification: 'ENTITY',
  officeId: 2,
  officeName: 'North',
  channel: 'BANORTE',
  direction: 'OUTGOING',
  executionMode: 'HOST_TO_HOST',
  currencyCode: 'MXN',
  amount: 90,
  authorizationStatus: 'AUTHORIZED',
  processingStatus: 'SETTLED',
  reconciliationStatus: 'RECONCILED',
  batchReference: 'LOT-20261228-000100',
  clientId: 41,
  loanId: 42,
  accessoryFolio: 'ACC-20261228-000001',
  recordedAt: '2026-12-28T12:30:00Z',
  masked: false
};

const total = REPORT_SUMMARY.totals[1];

export const DAY_REPORT: Sent<DayReport> = {
  businessDate: '2026-12-28',
  status: 'PENDING_AUTHORIZATION',
  conditions: [
    'PENDING_AUTHORIZATION',
    'RECONCILIATION_REQUIRED'
  ],
  figures: {
    batches: [
      {
        serviceCode: 'SUPPLIER_PAYMENTS',
        classification: 'ENTITY',
        channel: 'BANORTE',
        currencyCode: 'MXN',
        processingStatus: 'DRAFT',
        authorizationStatus: 'PENDING_CHECKER',
        batches: 2,
        transactions: 3,
        amount: 75.5
      }
    ],
    externalMovements: [
      {
        channel: 'BANORTE',
        classification: 'CUSTOMER',
        transactionType: 'REFERENCED_DEPOSIT',
        currencyCode: 'MXN',
        processingStatus: 'ACCEPTED',
        transactions: 1,
        amount: 110.25
      },
      {
        channel: 'INTERNAL',
        classification: 'ADMINISTRATIVE',
        transactionType: 'PAYROLL',
        currencyCode: 'MXN',
        processingStatus: 'DRAFT',
        transactions: 1,
        amount: 9999
      }
    ],
    notBatched: 1,
    nextCycle: 4,
    rejectedMovements: 5,
    openIssues: 6,
    earlierBatchesOpen: 7,
    toReconcile: 8,
    statements: { matched: 9, open: 10, discrepancies: 11, awaitingSettlement: 12 }
  },
  recorded: null,
  movements: { ...REPORT_SUMMARY, fromDate: '2026-12-28' },
  earlier: {
    oldestBusinessDate: '2026-12-20',
    transactions: 2,
    totals: [total],
    figures: [{ metric: 'DISCREPANCY', transactions: 2, amounts: [{ ...total, transactions: 2 }] }]
  }
};

export const RECORDED_DAY = {
  id: 5,
  runId: 3,
  businessDate: '2026-12-28',
  status: 'COMPLETED_WITH_EXCEPTIONS',
  conditions: ['COMPLETED_WITH_EXCEPTIONS'],
  // Written before statements were read.
  figures: { ...DAY_REPORT.figures!, notBatched: 0, toReconcile: 33, statements: null as null },
  createdAt: '2026-12-28T23:50:00Z'
};

export const AUDIT_OPTIONS: AuditOptions = {
  eventTypes: [
    'STATUS_CHANGED',
    'REPORT_EXPORTED',
    'FILE_STATUS_CHANGED'
  ],
  dimensions: [
    'CLASSIFICATION',
    'PROCESSING',
    'AUTHORIZATION',
    'RECONCILIATION'
  ],
  resources: [
    'TRANSACTION',
    'BATCH',
    'EXCHANGE_FILE'
  ],
  actors: [
    { id: 12, username: 'checker', displayName: 'Ana Checker' },
    { id: 13, username: 'system', displayName: null }
  ],
  maximumDays: 366
};

export const SIGNATURE: AuditEntry = {
  id: 'AUDIT-57',
  source: 'AUDIT',
  eventType: 'STATUS_CHANGED',
  dimension: 'AUTHORIZATION',
  resource: 'BATCH',
  resourceId: 4,
  reference: 'LOT-20261228-000004',
  correlationReference: null,
  officeId: 1,
  previousStatus: 'PENDING_CHECKER',
  newStatus: 'AUTHORIZED',
  actor: { id: 12, username: 'checker', displayName: 'Ana Checker' },
  clientIp: '192.0.2.10',
  businessDate: '2026-12-28',
  recordedAt: '2026-12-29T01:30:00Z',
  reason: 'Reviewed',
  contentHash: 'abc123',
  details: {
    policy: 'POLICY-1',
    requirement: 'STANDARD',
    amount: '9007199254740993.01',
    currency: 'MXN',
    idempotencyKey: 'secret-key',
    requestHash: 'secret-hash'
  },
  masked: false
};

export const FILE_STEP: AuditEntry = {
  ...SIGNATURE,
  id: 'FILE-57',
  source: 'FILE',
  eventType: 'FILE_STATUS_CHANGED',
  dimension: 'PROCESSING',
  resource: 'EXCHANGE_FILE',
  resourceId: 8,
  reference: 'PAGOS001.pag',
  correlationReference: 'LOT-20261228-000004',
  previousStatus: 'PUBLISHING',
  newStatus: 'OUTCOME_UNKNOWN',
  actor: null,
  clientIp: null,
  reason: null,
  details: null
};

export const MASKED_ACCESSORY: AuditEntry = {
  ...SIGNATURE,
  id: 'AUDIT-58',
  eventType: 'ACCESSORY_GENERATED',
  dimension: null,
  resource: 'ACCESSORY',
  resourceId: 1,
  reference: null,
  previousStatus: null,
  newStatus: 'GENERATED',
  reason: null,
  details: null,
  masked: true
};
