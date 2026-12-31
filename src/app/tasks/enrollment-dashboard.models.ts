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
