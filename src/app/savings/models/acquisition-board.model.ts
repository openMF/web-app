/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export type AcquisitionStageCode = 'ONBOARDING' | 'COMPLIANCE' | 'APPROVAL' | 'ACTIVATION' | 'DEPOSIT' | 'WITHDRAWAL';

export type AcquisitionStageStatus =
  | 'COMPLETED'
  | 'CURRENT'
  | 'PENDING'
  | 'BLOCKED'
  | 'CANCELLED'
  | 'CLOSED'
  | 'FAILED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | (string & {});

export interface AcquisitionStageDetails {
  source?: string | null;
  sourceStatus?: string | null;
  actorId?: number | null;
  actorName?: string | null;
  sourceReference?: string | null;
  reason?: string | null;
  transactionId?: number | null;
  amount?: number | null;
  /** Exact decimal string of `amount`, when the backend sends it; a JSON number can lose precision. */
  amountExact?: string | null;
  currencyCode?: string | null;
  accountStatus?: string | null;
}

export interface AcquisitionStage {
  code: AcquisitionStageCode;
  name: string;
  status: AcquisitionStageStatus;
  completedOn?: string | null;
  details?: AcquisitionStageDetails | null;
}

export interface AcquisitionBoard {
  clientId: number;
  accountId: number;
  prospectId?: number | null;
  currentStage?: AcquisitionStageCode | null;
  stages: AcquisitionStage[];
  /** The v1.3 journey. Older versions of the savings plugin do not send it. */
  dashboard?: AcquisitionDashboard | null;
}

/** Whether Twenty CRM could be read, is current and has exactly one Opportunity linked to the account. */
export type AcquisitionSourceStatus = 'AVAILABLE' | 'STALE' | 'UNAVAILABLE' | 'NOT_LINKED' | 'AMBIGUOUS';

export type AcquisitionCrmState =
  | 'NEW'
  | 'DATA_CAPTURED'
  | 'IDENTIFICATION_AND_TAX_DOCUMENTS'
  | 'UNDER_VERIFICATION'
  | 'ACTION_REQUIRED'
  | 'VERIFIED'
  | 'COMPLIANCE_REVIEW'
  | 'HUMAN_REVIEW'
  | 'PROPOSAL'
  | 'CONFIRMATION'
  | 'WON'
  | 'LOST'
  | 'UNKNOWN';

export type AcquisitionJourneyStageStatus =
  'COMPLETED' | 'CURRENT' | 'ACTION_REQUIRED' | 'PENDING' | 'BLOCKED' | 'CANCELLED' | 'UNAVAILABLE';

export type AcquisitionSource = 'TWENTY_CRM' | 'MIFOS_X' | 'TWENTY_CRM_AND_MIFOS_X';

export type AcquisitionDocument =
  | 'IDENTIFICATION'
  | 'TAX_CERTIFICATE'
  | 'PROOF_OF_ADDRESS'
  | 'BANK_STATEMENTS'
  | 'INTERNAL_CONTROL_APPROVAL'
  | 'SIGNED_CONTRACT'
  | 'ACCOUNT_RECORD';

export type AcquisitionEventType =
  | 'COMMERCIAL_REGISTRATION'
  | 'OFFER_ACCEPTED'
  | 'DATA_CAPTURED'
  | 'DOCUMENTS_RECEIVED'
  | 'VERIFICATION_STARTED'
  | 'DOCUMENT_VALIDATED'
  | 'ACTION_REQUIRED'
  | 'FILE_VERIFIED'
  | 'COMPLIANCE_REVIEW'
  | 'HUMAN_REVIEW'
  | 'PROPOSAL'
  | 'APPROVAL'
  | 'CONFIRMATION'
  | 'WON'
  | 'LOST'
  | 'ACCOUNT_ACTIVATED'
  | 'FIRST_DEPOSIT'
  | 'WITHDRAWAL';

export interface AcquisitionAging {
  /** Null when the last action is not known; it is never zero in that case. */
  days: number | null;
  trafficLight: 'NONE' | 'YELLOW' | 'ORANGE' | 'RED' | 'UNKNOWN';
  source: string;
}

export interface AcquisitionAccount {
  accountNumber: string | null;
  productName: string | null;
  depositType: string | null;
  status: string;
  activatedOn: string | null;
  activatedBy: string | null;
  branch: string | null;
  assignedExecutive: string | null;
  legalForm: 'PERSON' | 'ENTITY' | null;
  currencyCode: string | null;
  balance: string | null;
  availableBalance: string | null;
}

export interface AcquisitionJourneyStage {
  code: AcquisitionStageCode;
  status: AcquisitionJourneyStageStatus;
  source: AcquisitionSource;
  enteredAt: string | null;
  completedAt: string | null;
  durationMinutes: number | null;
  durationDays: number | null;
  lastActionAt: string | null;
  lastAction: string | null;
  aging: AcquisitionAging | null;
  responsibleOfficer: string | null;
  responsibleDepartment: string | null;
  pendingRequirements: string[] | null;
  actionRequiredReason: string | null;
  sourceReference: string | null;
}

export interface AcquisitionRequirement {
  document: AcquisitionDocument;
  /** Null while the legal form of the customer is not known. */
  required: boolean | null;
  status: 'VALIDATED' | 'PENDING_VALIDATION' | 'ACTION_REQUIRED' | 'OPTIONAL' | 'NOT_YET_REQUIRED' | 'UNAVAILABLE';
  validatedAt: string | null;
  reason: string | null;
}

export interface AcquisitionTimelineEvent {
  occurredAt: string | null;
  stage: AcquisitionStageCode | null;
  type: AcquisitionEventType;
  document: AcquisitionDocument | null;
  actor: string | null;
  department: string | null;
  humanDecision: boolean;
  reason: string | null;
  source: AcquisitionSource;
  transactionId: number | null;
  amount: string | null;
}

export interface AcquisitionTransaction {
  transactionId: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  transactionDate: string;
  recordedAt: string | null;
  /** The time it was recorded, or only its date when it was posted for another day. */
  occurredAt: string;
  amount: string;
  runningBalance: string | null;
  /** Null unless a teller operation or an account transfer proves it. */
  channel: 'TELLER' | 'ACCOUNT_TRANSFER' | null;
  paymentType: string | null;
  teller: string | null;
  cashier: string | null;
  branch: string | null;
}

export interface AcquisitionOperations {
  currencyCode: string | null;
  depositCount: number;
  withdrawalCount: number;
  totalDeposits: string;
  totalWithdrawals: string;
  firstDeposit: AcquisitionTransaction | null;
  firstWithdrawal: AcquisitionTransaction | null;
  recent: AcquisitionTransaction[];
  daysFromOnboardingToFirstDeposit: number | null;
}

export interface AcquisitionFileIndexSummary {
  status: 'COMPLETE' | 'MISSING_ITEMS' | 'UNKNOWN';
  indexedCount: number | null;
  requiredCount: number | null;
  missingCount: number | null;
}

/** Times are UTC instants, or calendar dates where only the date is recorded. Amounts are exact decimals. */
export interface AcquisitionDashboard {
  sourceStatus: AcquisitionSourceStatus;
  sourceObservedAt: string | null;
  crmState: AcquisitionCrmState | null;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'LOST' | 'UNKNOWN';
  currentStage: AcquisitionStageCode | null;
  applicationId: string | null;
  maskedIdHash: string | null;
  originatingCreditApplicationId: string | null;
  account: AcquisitionAccount;
  stages: AcquisitionJourneyStage[];
  requirements: AcquisitionRequirement[];
  timeline: AcquisitionTimelineEvent[];
  operations: AcquisitionOperations;
  fileIndexSummary: AcquisitionFileIndexSummary | null;
  retention: { periodYears: number | null; policyReference: string | null };
}

export interface AcquisitionFileIndexEntry {
  document: AcquisitionDocument;
  stage: AcquisitionStageCode;
  system: 'DIDIT' | 'SYNTAGE' | 'CREDIT_BUREAU' | 'MIFIEL' | 'MIFOS_X' | 'REPOSITORY' | null;
  externalId: string | null;
  custodian: string | null;
  status: 'INDEXED' | 'MISSING' | 'NOT_YET_REQUIRED' | 'OPTIONAL' | 'UNKNOWN';
}

export interface AcquisitionFileAccess {
  accessedAt: string;
  user: string;
  role: string | null;
  resource: string;
}

/** Where each document is kept, never the document. Reading it is logged by the backend. */
export interface AcquisitionFileIndex extends AcquisitionFileIndexSummary {
  applicationId: string | null;
  entries: AcquisitionFileIndexEntry[] | null;
  accessLog: AcquisitionFileAccess[] | null;
}
