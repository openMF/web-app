/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export type EnrollmentDashboardStageName = 'COMMERCIAL_REGISTRATION' | 'BIOMETRICS_KYC' | 'COMPLIANCE' | 'ACTIVATION';

export type EnrollmentCrmState =
  | 'NEW'
  | 'DATA_COLLECTED'
  | 'IDENTIFICATION_AND_TAX_DOCUMENTS'
  | 'UNDER_VERIFICATION'
  | 'ACTION_REQUIRED'
  | 'VERIFIED'
  | 'HUMAN_REVIEW'
  | 'COMPLIANCE_REVIEW'
  | 'WON'
  | 'LOST'
  | 'UNKNOWN';

type EnrollmentStageStatus = 'UNKNOWN' | 'IN_PROGRESS' | 'COMPLETED';

export interface EnrollmentDashboard {
  sourceStatus: 'AVAILABLE' | 'MISSING' | 'STALE' | 'UNAVAILABLE';
  sourceObservedAt: string | null;
  status: EnrollmentStageStatus | 'LOST';
  currentStage: EnrollmentDashboardStageName | null;
  crmState: EnrollmentCrmState | null;
  mifosClientId: number | null;
  mifosClientActive: boolean;
  stages: EnrollmentDashboardStage[];
  humanDecisions: EnrollmentDecision[] | null;
  // Backends before v1.3 omit the fields below. Null means that the CRM did not supply the value.
  applicationId?: string | null;
  maskedIdHash?: string | null;
  timeline?: EnrollmentTimelineEvent[] | null;
  fileIndexSummary?: EnrollmentFileIndexSummary | null;
  retention?: EnrollmentRetention | null;
  c0441?: { status: 'COMPLETE' | 'INCOMPLETE' | 'NOT_APPLICABLE' | 'UNKNOWN' } | null;
}

export interface EnrollmentDashboardStage {
  name: EnrollmentDashboardStageName;
  status: EnrollmentStageStatus;
  enteredAt?: string | null;
  completedAt?: string | null;
  lastActionAt?: string | null;
  lastAction?: string | null;
  responsibleOfficer?: string | null;
  responsibleRole?: string | null;
  pendingRequirements?: string[] | null;
  actionRequiredReason?: string | null;
  kycLevel?: 1 | 2 | 3 | null;
  aging?: EnrollmentDashboardAging | null;
}

export interface EnrollmentDashboardAging {
  days: number | null;
  trafficLight: 'NONE' | 'YELLOW' | 'ORANGE' | 'RED' | 'UNKNOWN';
  source: 'TWENTY_CRM_TIMELINE' | null;
}

export interface EnrollmentDecision {
  type: 'HUMAN_REVIEW' | 'CREDIT_BUREAU_AUTHORIZATION' | 'AML_DECISION' | 'ONBOARDING_APPROVAL';
  decision: string | null;
  responsibleUser: string;
  decidedAt: string;
}

export interface EnrollmentTimelineEvent {
  occurredAt: string;
  stage: EnrollmentDashboardStageName | null;
  title: string | null;
  actor: string | null;
  humanDecision: boolean;
  source: 'TWENTY_CRM' | 'MIFOS_X' | null;
}

/** The counts cover the documents needed up to the current stage and are null while the status is UNKNOWN. */
export interface EnrollmentFileIndexSummary {
  status: 'COMPLETE' | 'MISSING_ITEMS' | 'UNKNOWN';
  indexedCount: number | null;
  requiredCount: number | null;
  missingCount: number | null;
}

export interface EnrollmentRetention {
  status: 'NOT_STARTED' | 'ACTIVE' | 'NOT_APPLICABLE' | 'UNKNOWN';
  /** Calendar date without a time zone. */
  retainUntil: string | null;
  extended: boolean | null;
  extensionReason: 'AUDIT' | 'LITIGATION' | 'PROCEEDING' | null;
}

/** Reading it is an audited access to the client's file. */
export interface EnrollmentFileIndex extends EnrollmentFileIndexSummary {
  entries: EnrollmentFileIndexEntry[] | null;
  accessLog: EnrollmentFileAccess[] | null;
}

export interface EnrollmentFileIndexEntry {
  documentType: string | null;
  stage: EnrollmentDashboardStageName | null;
  system: 'DIDIT' | 'SYNTAGE' | 'CREDIT_BUREAU' | 'MIFIEL' | 'MIFOS_X' | 'REPOSITORY' | null;
  externalId: string | null;
  custodian: string | null;
  /** Null when it is not known whether the document is needed yet. */
  status: 'INDEXED' | 'MISSING' | 'NOT_YET_REQUIRED' | null;
}

export interface EnrollmentFileAccess {
  accessedAt: string;
  user: string;
  role: string;
  resource: 'FILE_INDEX';
}
