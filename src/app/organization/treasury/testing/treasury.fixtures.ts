/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthorizationDetail, AuthorizationRequest } from '../treasury.models';

/** Answers recorded from the treasury API with synthetic data, amounts as numbers like the backend sends them. */
export const MAKER = { id: 4, username: 'maker', displayName: 'Ana Maker' };
export const CHECKER = { id: 5, username: 'checker', displayName: 'Mariana Checker' };

type Raw<T, K extends keyof T> = Omit<T, K> & Record<K, unknown>;
export type RawRequest = Raw<AuthorizationRequest, 'amount'>;
export type RawDetail = Raw<AuthorizationDetail, 'request' | 'totals' | 'limits' | 'authorizedAmount'> & {
  request: RawRequest;
};

export function rawRequest(changes: Partial<RawRequest> = {}): RawRequest {
  return {
    id: 3,
    batchId: 3,
    reference: 'LOT-20261228-000011',
    businessDate: '2026-12-28',
    serviceCode: 'CUSTOMER_PAYMENTS',
    channel: 'BANORTE',
    classification: 'CUSTOMER',
    currencyCode: 'MXN',
    amount: 300.3,
    transactionCount: 2,
    officeId: 1,
    officeName: 'Head Office',
    maker: MAKER,
    submittedAt: '2026-12-28T17:06:30.218489Z',
    status: 'PENDING_CHECKER',
    processingStatus: 'DRAFT',
    risk: 'GREEN',
    requirement: 'STANDARD',
    reasons: [],
    exceptionRequired: false,
    exceptionReason: null,
    policyReference: 'TEST-POLICY-1',
    configurationVersion: 1,
    problems: [],
    permittedActions: [
      'APPROVE',
      'REJECT'
    ],
    ...changes
  };
}

export function rawDetail(request: Partial<RawRequest> = {}, changes: Partial<RawDetail> = {}): RawDetail {
  return {
    request: rawRequest(request),
    contentHash: '988179f94c081e1ae89db9217ba205b1ce54b927213cab0e63134098428e8a70',
    accountReference: 'BANORTE-CUSTOMERS',
    layoutVersion: 'TEST-PP-1',
    batchVersion: 1,
    totals: [{ transactionType: 'CUSTOMER_WITHDRAWAL', transactionCount: 2, amount: 300.3 }],
    limits: [
      {
        limit: 'BATCH',
        classification: null,
        evaluated: 300.3,
        warning: 1500.5,
        maximum: 2000,
        ceiling: 6000,
        outcome: 'WITHIN'
      },
      {
        limit: 'ITEM',
        classification: null,
        evaluated: 2,
        warning: null,
        maximum: 80,
        ceiling: 100,
        outcome: 'WITHIN'
      }
    ],
    authorizedAmount: null,
    checker: null,
    exceptionApprover: null,
    ...changes
  };
}

export const RED: Partial<RawRequest> = {
  risk: 'RED',
  requirement: 'EXCEPTION',
  reasons: ['TRANSACTION_LIMIT_EXCEEDED'],
  exceptionRequired: true,
  exceptionReason: 'Agreed with the customer',
  permittedActions: [
    'REFER',
    'REJECT'
  ]
};

export const LINES = {
  totalFilteredRecords: 2,
  pageItems: [
    {
      lineNumber: 1,
      transactionId: 9,
      reference: 'TRX-20261228-000009',
      transactionType: 'CUSTOMER_WITHDRAWAL',
      currencyCode: 'MXN',
      amount: 100.1,
      processingStatus: 'DRAFT',
      clientId: null as number | null,
      loanId: null as number | null,
      folio: null as string | null,
      destinationAccountReference: null as string | null,
      masked: true
    },
    {
      lineNumber: 2,
      transactionId: 10,
      reference: 'TRX-20261228-000010',
      transactionType: 'CUSTOMER_WITHDRAWAL',
      currencyCode: 'MXN',
      amount: 200.2,
      processingStatus: 'DRAFT',
      clientId: 1,
      loanId: 7,
      folio: 'ACC-20261228-000086',
      destinationAccountReference: 'BENEFICIARY-1',
      masked: false
    }
  ]
};

export function event(id: number, changes: object = {}) {
  return {
    id,
    type: 'STATUS_CHANGED',
    dimension: 'AUTHORIZATION',
    fromStatus: 'UNSUBMITTED',
    toStatus: 'PENDING_CHECKER',
    actor: MAKER,
    clientIp: '10.0.0.8',
    businessDate: '2026-12-28',
    recordedAt: '2026-12-28T17:06:36.796699Z',
    reason: null as string | null,
    contentHash: '988179f94c081e1a',
    details: { amount: 300.3 },
    ...changes
  };
}

const RUN = {
  id: 1,
  job: 'END_OF_DAY',
  trigger: 'MANUAL',
  businessDate: '2026-12-27',
  configurationVersion: 1,
  status: 'COMPLETED_WITH_EXCEPTIONS',
  startedBy: 12,
  startedAt: '2026-12-28T17:06:29.447440Z',
  completedAt: '2026-12-28T17:06:29.474812Z',
  batchesDiscovered: 0,
  batchesProcessed: 0,
  transactionsProcessed: 0,
  itemsRejected: 0,
  itemsFailed: 2,
  retries: 0,
  pendingAuthorization: 1,
  pendingResponse: 0,
  errorCode: null as string | null
};
export const RUNS = { totalFilteredRecords: 1, pageItems: [RUN] };

export const STATUS = {
  integration: {
    treasuryEnabled: true,
    dailyBatchEnabled: true,
    environment: 'TEST',
    agentIntervalMinutes: 15,
    cutoffTime: '12:00',
    authorizationDeadline: '13:45',
    transmissionTime: '14:00',
    businessTimezone: 'America/Mexico_City',
    problems: ['EXCHANGE_NOT_INSTALLED']
  },
  jobs: [
    {
      job: 'AGENT_CYCLE',
      active: true,
      cronExpression: '0 0/15 * * * ?',
      nextRunAt: '2026-12-28T17:15:00Z',
      lastAttempt: null as object | null,
      lastSuccess: null as object | null
    },
    {
      job: 'END_OF_DAY',
      active: false,
      cronExpression: '0 5 23 * * ?',
      nextRunAt: null as string | null,
      lastAttempt: RUN as object | null,
      lastSuccess: RUN as object | null
    }
  ],
  running: null as object | null,
  figures: {
    pendingAuthorizationBatches: 35,
    authorizedAwaitingProcessing: 2,
    expiredBatches: 4,
    publishedFiles: null as number | null,
    pendingBankResponses: null as number | null,
    unknownOutcomes: null as number | null,
    rejectedBatches: 6,
    failedBatches: 7,
    rejectedMovements: 0,
    waitingRetries: 0,
    requiringReview: 9,
    readyForReconciliation: 0
  },
  stp: {
    enabled: false,
    environment: 'DISABLED',
    contractVersion: null as string | null,
    problems: ['STP_DISABLED'],
    ordersToSend: 0,
    ordersAwaitingAnswer: 0,
    unknownOrders: 0,
    eventsToProcess: 0,
    unmatchedDeposits: 0
  }
};

export const BATCH = {
  id: 16,
  reference: 'LOT-20261228-000100',
  businessDate: '2026-12-28',
  serviceCode: 'CUSTOMER_PAYMENTS_USD',
  classification: 'CUSTOMER',
  channel: 'BANORTE',
  currencyCode: 'USD',
  transactionCount: 1,
  totalAmount: 77.7,
  configurationVersion: 1,
  layoutVersion: 'TEST-PP-1',
  processingStatus: 'DRAFT',
  authorizationStatus: 'AUTHORIZED',
  daily: true,
  fileId: null as number | null,
  fileName: null as string | null,
  fileStatus: null as string | null,
  fileErrorCode: null as string | null,
  fileAttempts: null as number | null,
  fileNextAttemptAt: null as string | null,
  issueId: null as number | null,
  issueStatus: null as string | null,
  issueErrorCode: null as string | null,
  version: 2
};

const movement = {
  channel: 'BANORTE',
  classification: 'CUSTOMER',
  transactionType: 'REFERENCED_DEPOSIT',
  currencyCode: 'MXN',
  processingStatus: 'DRAFT',
  transactions: 1,
  amount: 510.1
};
export const DAY = {
  id: 1,
  runId: 1,
  businessDate: '2026-12-27',
  status: 'PENDING_AUTHORIZATION',
  conditions: ['PENDING_AUTHORIZATION'],
  figures: {
    batches: [
      {
        serviceCode: 'SUPPLIER_PAYMENTS',
        classification: 'ENTITY',
        channel: 'BANORTE',
        currencyCode: 'MXN',
        processingStatus: 'DRAFT',
        authorizationStatus: 'AUTHORIZED',
        batches: 1,
        transactions: 1,
        amount: 20.25
      }
    ],
    externalMovements: [
      { ...movement, currencyCode: 'USD', amount: 41 },
      movement,
      { ...movement, channel: 'STP', transactionType: 'STP_INCOMING', amount: 320 }
    ]
  },
  createdAt: '2026-12-28T17:06:29.472777Z'
};

/** Refusals carry their code in `errors`; only the general conflict has it at the top. */
export function refusal(code: string, message = 'Refused') {
  return {
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    defaultUserMessage: 'Errors contain reason for domain rule violation.',
    errors: [{ userMessageGlobalisationCode: `error.msg.treasury.${code}`, defaultUserMessage: message }]
  };
}
export const CONFLICT = {
  userMessageGlobalisationCode: 'error.msg.treasury.conflict',
  defaultUserMessage: 'The request changed.',
  errors: [] as object[]
};
