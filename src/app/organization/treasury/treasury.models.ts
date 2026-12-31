/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { ConnectionStatus, ProcessingQuery } from './processing/processing.models';

/**
 * Answers of the treasury API of the savings plugin (`/v2/treasury`).
 *
 * Every amount is the exact decimal the backend sent, as text: `TreasuryMoneyPipe` shows it and nothing
 * here calculates with it. Codes are plain strings where a later backend may add values.
 */
export type ExactDecimal = string;

export const AUTHORIZATION_STATUSES = [
  'PENDING_CHECKER',
  'PENDING_EXCEPTION',
  'AUTHORIZED',
  'REJECTED',
  'VOIDED'
] as const;

/** A batch also has a status before anybody asked for its authorization. */
export const BATCH_AUTHORIZATION_STATUSES = [
  'UNSUBMITTED',
  ...AUTHORIZATION_STATUSES
] as const;

export const PROCESSING_STATUSES = [
  'DRAFT',
  'READY_FOR_TRANSMISSION',
  'TRANSMITTING',
  'TRANSMITTED',
  'ACKNOWLEDGED',
  'UNCERTAIN',
  'ACCEPTED',
  'SETTLED',
  'REJECTED',
  'FAILED',
  'CANCELLED'
] as const;

export const CLASSIFICATIONS = [
  'CUSTOMER',
  'ENTITY',
  'CREDIT_ACCESSORY',
  'ADMINISTRATIVE',
  'UNCLASSIFIED'
] as const;

export const CHANNELS = [
  'BANORTE',
  'STP',
  'INTERNAL'
] as const;

export const TRANSACTION_TYPES = [
  'REFERENCED_DEPOSIT',
  'CUSTOMER_WITHDRAWAL',
  'CREDIT_DISBURSEMENT',
  'STP_INCOMING',
  'STP_OUTGOING',
  'CREDIT_ACCESSORY',
  'OPERATIONAL_INCOME',
  'OPERATIONAL_EXPENSE',
  'SUPPLIER_PAYMENT',
  'SERVICE_PAYMENT',
  'INTERNAL_TREASURY_MOVEMENT',
  'PAYROLL',
  'OTHER_ADMINISTRATIVE',
  'UNCLASSIFIED'
] as const;

export type Risk = 'GREEN' | 'AMBER' | 'RED' | 'UNAVAILABLE';
export type Requirement = 'STANDARD' | 'REINFORCED' | 'EXCEPTION';
export type PermittedAction = 'APPROVE' | 'REFER' | 'REJECT' | 'APPROVE_EXCEPTION' | 'REJECT_EXCEPTION' | 'WITHDRAW';

export interface Page<T> {
  totalFilteredRecords: number;
  pageItems: T[];
}

export interface TreasuryUser {
  id: number;
  username: string;
  displayName: string | null;
}

export interface AuthorizationRequest {
  id: number;
  batchId: number;
  reference: string;
  businessDate: string;
  serviceCode: string;
  channel: string;
  classification: string;
  currencyCode: string;
  amount: ExactDecimal;
  transactionCount: number;
  officeId: number;
  officeName: string;
  maker: TreasuryUser;
  submittedAt: string;
  status: string;
  processingStatus: string;
  risk: Risk;
  requirement: Requirement;
  reasons: string[];
  exceptionRequired: boolean;
  exceptionReason: string | null;
  policyReference: string | null;
  configurationVersion: number;
  problems: string[];
  permittedActions: PermittedAction[];
}

export interface TransactionTypeTotal {
  transactionType: string;
  transactionCount: number;
  amount: ExactDecimal;
}

export interface LimitEvaluation {
  limit: string;
  classification: string | null;
  evaluated: ExactDecimal | null;
  warning: ExactDecimal | null;
  maximum: ExactDecimal | null;
  ceiling: ExactDecimal | null;
  outcome: string;
}

/** Limits on the number of movements; every other limit is an amount. */
export const COUNT_LIMITS: readonly string[] = [
  'ITEM',
  'DAILY_OPERATION'
];

export interface Signature {
  user: TreasuryUser;
  decision: string;
  reason: string | null;
  decidedAt: string;
}

export interface AuthorizationDetail {
  request: AuthorizationRequest;
  /** What a decision signs: the backend refuses it once the content of the batch is another one. */
  contentHash: string;
  accountReference: string | null;
  layoutVersion: string | null;
  batchVersion: number;
  totals: TransactionTypeTotal[];
  limits: LimitEvaluation[];
  authorizedAmount: ExactDecimal | null;
  checker: Signature | null;
  exceptionApprover: Signature | null;
}

export interface AuthorizationLine {
  lineNumber: number;
  transactionId: number;
  reference: string;
  transactionType: string;
  currencyCode: string;
  amount: ExactDecimal;
  processingStatus: string;
  clientId: number | null;
  loanId: number | null;
  folio: string | null;
  destinationAccountReference: string | null;
  /** The backend withheld who and where, because this user may not read clients. */
  masked: boolean;
}

export interface TreasuryEvent {
  id: number;
  type: string;
  dimension: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  actor: TreasuryUser | null;
  recordedAt: string;
  reason: string | null;
  details?: {
    movement?: string;
    statementRecord?: number;
    fileId?: number;
    line?: number;
    stpEventId?: number;
    runId?: number;
  };
}

/** The whole body of a decision: the backend refuses any other field. */
export interface AuthorizationDecision {
  contentHash: string;
  reason: string | null;
  idempotencyKey: string;
}

export interface AuthorizationQuery {
  businessDate?: string;
  transactionType?: string;
  classification?: string;
  channel?: string;
  currencyCode?: string;
  officeId?: string;
  status?: string;
  reference?: string;
  submittedByMe?: boolean;
}

export interface BatchQuery extends ProcessingQuery {
  daily?: boolean;
  processingStatus?: string;
  authorizationStatus?: string;
}

export interface PageQuery {
  offset: number;
  limit: number;
  orderBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface ProcessingRun {
  id: number;
  job: string;
  trigger: string;
  businessDate: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  batchesDiscovered: number;
  batchesProcessed: number;
  transactionsProcessed: number;
  itemsRejected: number;
  itemsFailed: number;
  errorCode: string | null;
}

export interface TreasuryJob {
  job: string;
  active: boolean;
  nextRunAt: string | null;
  lastAttempt: ProcessingRun | null;
  lastSuccess: ProcessingRun | null;
}

export interface HostToHostIntegration {
  treasuryEnabled: boolean;
  dailyBatchEnabled: boolean;
  /** `null` until a configuration is in force. */
  environment: string | null;
  agentIntervalMinutes: number | null;
  cutoffTime: string | null;
  authorizationDeadline: string | null;
  transmissionTime: string | null;
  businessTimezone: string | null;
  problems: string[];
}

export interface StpIntegration {
  enabled: boolean;
  environment: string | null;
  contractVersion: string | null;
  problems: string[];
  ordersToSend: number;
  ordersAwaitingAnswer: number;
  unknownOrders: number;
}

/** `null` means the backend cannot tell, which is not the same as zero. */
export interface ProcessingFigures {
  pendingAuthorizationBatches: number | null;
  authorizedAwaitingProcessing: number | null;
  expiredBatches: number | null;
  publishedFiles?: number | null;
  pendingBankResponses: number | null;
  unknownOutcomes: number | null;
  rejectedBatches: number | null;
  failedBatches: number | null;
  rejectedMovements: number | null;
  waitingRetries: number | null;
  requiringReview: number | null;
  readyForReconciliation: number | null;
}

export interface ProcessingStatus {
  integration: HostToHostIntegration;
  jobs: TreasuryJob[];
  running: ProcessingRun | null;
  figures: ProcessingFigures;
  stp: StpIntegration | null;
  operations?: { connections: ConnectionStatus[]; openDiscrepancies?: number | null };
}

export interface BatchProgress {
  id: number;
  reference: string;
  businessDate: string;
  serviceCode: string;
  classification: string;
  channel: string;
  currencyCode: string;
  transactionCount: number;
  totalAmount: ExactDecimal;
  configurationVersion: number;
  layoutVersion: string | null;
  processingStatus: string;
  authorizationStatus: string;
  daily: boolean;
  fileId?: number | null;
  fileName?: string | null;
  fileStatus: string | null;
  fileErrorCode: string | null;
  fileAttempts: number | null;
  fileNextAttemptAt: string | null;
  issueId?: number | null;
  issueStatus: string | null;
  issueErrorCode: string | null;
}

export interface BatchLineTotal {
  processingStatus: string;
  resultCode: string | null;
  transactions: number;
  amount: ExactDecimal;
}

export interface BatchOutcome {
  id: number;
  stage: string;
  result: string;
  serviceCode?: string | null;
  batchId?: number | null;
  batchReference?: string | null;
  fileId?: number | null;
  transactions: number | null;
  errorCode: string | null;
  recordedAt: string;
}

export interface BatchDetail {
  batch: BatchProgress;
  lines: BatchLineTotal[];
  outcomes: BatchOutcome[];
}

export interface DayBatchTotal {
  serviceCode: string;
  classification: string;
  channel: string;
  currencyCode: string;
  processingStatus: string;
  authorizationStatus: string;
  batches: number;
  transactions: number;
  amount: ExactDecimal;
}

export interface DayMovementTotal {
  channel: string;
  classification: string;
  transactionType: string;
  currencyCode: string;
  processingStatus: string;
  transactions: number;
  amount: ExactDecimal;
}

/** What the end of day counts. Groups of money are never added up. */
export interface DayFigures {
  batches: DayBatchTotal[];
  externalMovements: DayMovementTotal[];
  /** Payments that were ready at the cutoff and are in no batch. */
  notBatched: number;
  /** Payments recorded after the cutoff, for the next daily batch. */
  nextCycle: number;
  rejectedMovements: number;
  openIssues: number;
  earlierBatchesOpen: number;
  toReconcile: number;
  /** `null` in summaries that were recorded before statements were read. */
  statements: { matched: number; open: number; discrepancies: number; awaitingSettlement: number } | null;
}

export interface DaySummary {
  id: number;
  businessDate: string;
  status: string;
  conditions: string[];
  figures: DayFigures;
  createdAt: string;
}
