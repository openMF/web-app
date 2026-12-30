/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ExactDecimal } from '../treasury.models';

export const STATEMENT_STATUSES = [
  'RECEIVED',
  'UNMATCHED',
  'SUGGESTED',
  'DISCREPANCY',
  'MATCHED',
  'DUPLICATE',
  'EXPLAINED'
] as const;
export const STATEMENT_SOURCES = [
  'SYM',
  'MT942',
  'CEP',
  'STP'
] as const;
export const MOVEMENT_STATUSES = [
  'PENDING',
  'SUGGESTED',
  'DISCREPANCY',
  'RECONCILED'
] as const;
export const DIRECTIONS = [
  'INCOMING',
  'OUTGOING'
] as const;
export const FINDINGS = [
  'ENTRY_NOT_APPLIED',
  'CHANNEL_MISMATCH',
  'ACCOUNT_UNKNOWN',
  'ACCOUNT_MISMATCH',
  'FUNDS_GROUP_MISMATCH',
  'DIRECTION_MISMATCH',
  'CURRENCY_MISMATCH',
  'AMOUNT_PARTIAL',
  'AMOUNT_MISMATCH',
  'MOVEMENT_ALREADY_MATCHED',
  'DATE_BEFORE_MOVEMENT',
  'MOVEMENT_NOT_PAID',
  'CLASSIFICATION_REQUIRED',
  'MOVEMENT_NOT_ANSWERED',
  'MOVEMENT_IN_DISCREPANCY',
  'REFERENCE_DIFFERS',
  'ACCOUNT_NOT_RECORDED',
  'DATE_DIFFERS',
  'REFERENCE_MISSING',
  'EVIDENCE_INCOMPLETE',
  'MOVEMENT_NOT_FOUND',
  'MULTIPLE_CANDIDATES',
  'NO_CANDIDATE_AGREES',
  'ENTRY_REPEATED',
  'ENTRY_CONTRADICTED',
  'POSSIBLE_DUPLICATE',
  'OTHER'
] as const;

export type Finding = (typeof FINDINGS)[number];
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];
export type MovementStatus = (typeof MOVEMENT_STATUSES)[number];

export interface ReconciliationQuery {
  businessDate?: string;
  channel?: string;
  accountReference?: string;
  officeId?: string;
  transactionType?: string;
  classification?: string;
  direction?: string;
  currencyCode?: string;
  reference?: string;
  externalReference?: string;
}

export interface StatementQuery extends ReconciliationQuery {
  source?: string;
  status?: string;
  reasonCode?: string;
}

export interface MovementQuery extends ReconciliationQuery {
  processingStatus?: string;
  reconciliationStatus?: string;
}

interface MoneyGroup {
  channel: string;
  direction: string | null;
  currencyCode: string | null;
  amount: ExactDecimal | null;
}

export interface StatementFigure extends MoneyGroup {
  accountReference: string | null;
  status: StatementStatus;
  records: number;
}

export interface MovementFigure extends MoneyGroup {
  classification: string;
  reconciliationStatus: MovementStatus;
  transactions: number;
}

export interface ReconciliationSummary {
  businessDate: string;
  movements: MovementFigure[];
  records: StatementFigure[];
  awaitingSettlement: number;
  settlementRule: string | null;
  settlementBlocker: string | null;
}

export interface StatementRecord extends MoneyGroup {
  id: number;
  source: string;
  fileId: number | null;
  fileName: string | null;
  line: number | null;
  stpEventId: number | null;
  statementReference: string | null;
  entryReference: string | null;
  accountReference: string | null;
  operationDate: string | null;
  valueDate: string | null;
  internalReference: string | null;
  externalReference: string | null;
  operationCode: string | null;
  resultCode: string | null;
  meaning: string | null;
  booked: boolean;
  businessDate: string;
  receivedAt: string;
  status: StatementStatus;
  reasonCode: Finding | null;
  method: string | null;
  transactionId: number | null;
  movementReference: string | null;
  earlierRecordId: number | null;
  decidedBy: number | null;
  decidedAt: string | null;
  runId: number | null;
  version: number;
}

export interface ReconciliationTransaction {
  id: number;
  internalReference: string;
  externalReference: string | null;
  businessDate: string;
  type: string;
  classification: string;
  direction: string;
  channel: string;
  currencyCode: string;
  amount: ExactDecimal;
  processingStatus: string;
  reconciliationStatus: MovementStatus;
  createdBy: number;
  version: number;
}

export interface Candidate {
  transaction: ReconciliationTransaction;
  referenceAgrees: boolean;
  rejected: boolean;
  findings: Finding[];
  confirmable: boolean;
}

export interface StatementDetail {
  record: StatementRecord;
  movement: Movement | null;
  candidates: Candidate[];
}

export interface Movement {
  transaction: ReconciliationTransaction;
  matchedRecords: number;
  blockers: string[];
}

export interface MovementDetail {
  movement: Movement;
  records: StatementRecord[];
  settlement: {
    recordId: number;
    ruleVersion: string;
    configurationVersion: number;
    postingReferences: string[];
    businessDate: string;
    runId: number;
    settledBy: number;
    settledAt: string;
  } | null;
}

export interface ReviewedVersion {
  version: number;
  reason: string;
}

export type StatementDecision =
  | { action: 'confirm' | 'reject'; transactionId: number }
  | { action: 'discrepancy'; code: Finding }
  | { action: 'resolve'; resolution: 'EXPLAINED' | 'REEVALUATE' };
