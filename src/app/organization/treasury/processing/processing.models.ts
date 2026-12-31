/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ExactDecimal } from '../treasury.models';

export const ISSUE_KINDS = [
  'BATCH',
  'FILE',
  'RECORD',
  'STP_ORDER',
  'STP_EVENT'
] as const;
export const ISSUE_STATUSES = [
  'OPEN',
  'WAITING',
  'CLOSED'
] as const;

export interface ProcessingQuery {
  businessDate?: string;
  serviceCode?: string;
  channel?: string;
  currencyCode?: string;
  classification?: string;
}

export interface IssueQuery extends ProcessingQuery {
  status?: string;
  kind?: string;
}

export interface RunQuery extends ProcessingQuery {
  job?: string;
  status?: string;
}

export interface ProcessingIssue {
  id: number;
  kind: (typeof ISSUE_KINDS)[number];
  batchId: number | null;
  batchReference: string | null;
  fileId: number | null;
  serviceCode: string | null;
  businessDate: string | null;
  errorCode: string;
  status: (typeof ISSUE_STATUSES)[number];
  attempts: number;
  nextAttemptAt: string | null;
  retryable: boolean;
  answer: {
    line: number;
    movementReference: string | null;
    externalReference: string | null;
    resultCode: string | null;
    meaning: string | null;
    match: string | null;
    amount: ExactDecimal | null;
    currencyCode: string | null;
  } | null;
  stp: {
    transactionId: number | null;
    movementReference: string | null;
    trackingReference: string | null;
    providerReference: string | null;
    providerStatus: string | null;
    kind: string | null;
    meaning: string | null;
    amount: ExactDecimal | null;
    currencyCode: string | null;
  } | null;
  lastRunId: number;
  resolution: string | null;
  reason: string | null;
  closedBy: number | null;
  closedAt: string | null;
  version: number;
}

export interface ConnectionStatus {
  counterpart: 'BANORTE' | 'STP';
  state: string;
  problem: string | null;
  lastAnswerAt: string | null;
  lastFailureAt: string | null;
}
