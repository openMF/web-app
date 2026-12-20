/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { statusLabelKey, UNKNOWN_STATUS_LABEL_KEY } from '@pipes/status-label.pipe';

/** Translation keys for backend codes; unknown codes fall back to a neutral label, never the raw enum. */
export const STAGE_LABELS: Record<string, string> = {
  ONBOARDING: extract('creditOrigination.stages.ONBOARDING'),
  COMPLIANCE: extract('creditOrigination.stages.COMPLIANCE'),
  PARAMETRIC_SCORE: extract('creditOrigination.stages.PARAMETRIC_SCORE'),
  FILE_INTEGRATION: extract('creditOrigination.stages.FILE_INTEGRATION'),
  CREDIT_ANALYSIS: extract('creditOrigination.stages.CREDIT_ANALYSIS'),
  APPROVAL: extract('creditOrigination.stages.APPROVAL'),
  LEGAL_INSTRUMENTATION: extract('creditOrigination.stages.LEGAL_INSTRUMENTATION'),
  DISBURSEMENT: extract('creditOrigination.stages.DISBURSEMENT'),
  RECOVERY: extract('creditOrigination.stages.RECOVERY')
};

export const STATUS_LABELS: Record<string, string> = {
  COMPLETED: extract('creditOrigination.statuses.COMPLETED'),
  CURRENT: extract('creditOrigination.statuses.CURRENT'),
  PENDING: extract('creditOrigination.statuses.PENDING'),
  PAUSED: extract('creditOrigination.scoring.paused'),
  REJECTED: extract('creditOrigination.statuses.REJECTED'),
  BLOCKED: extract('creditOrigination.statuses.BLOCKED'),
  FAILED: extract('creditOrigination.statuses.FAILED'),
  CANCELLED: extract('creditOrigination.statuses.CANCELLED'),
  WITHDRAWN: extract('creditOrigination.statuses.WITHDRAWN'),
  WRITTEN_OFF: extract('creditOrigination.statuses.WRITTEN_OFF'),
  LOST: extract('creditOrigination.statuses.LOST')
};

export const COMPONENT_LABELS: Record<string, string> = {
  IDENTITY: extract('creditOrigination.scoring.components.IDENTITY'),
  BANK_STATEMENTS: extract('creditOrigination.scoring.components.BANK_STATEMENTS'),
  LEGAL_DOCUMENTATION: extract('creditOrigination.scoring.components.LEGAL_DOCUMENTATION'),
  CUSTOMER_PROFILE: extract('creditOrigination.customerProfile'),
  PAYMENT_CAPACITY: extract('creditOrigination.scoring.components.PAYMENT_CAPACITY'),
  SAT: extract('creditOrigination.scoring.components.SAT'),
  CREDIT_BUREAU: extract('creditOrigination.scoring.components.CREDIT_BUREAU'),
  RUG: extract('creditOrigination.scoring.components.RUG'),
  RPC: extract('creditOrigination.scoring.components.RPC'),
  SYNTAGE: extract('creditOrigination.scoring.components.SYNTAGE')
};

export const COMPONENT_STATUS_LABELS: Record<string, string> = {
  PENDING: extract('creditOrigination.scoring.statuses.PENDING'),
  IN_PROGRESS: extract('creditOrigination.scoring.statuses.IN_PROGRESS'),
  COMPLETED: extract('creditOrigination.scoring.statuses.COMPLETED'),
  FAILED: extract('creditOrigination.scoring.statuses.FAILED'),
  REJECTED: extract('creditOrigination.scoring.statuses.REJECTED'),
  UNAVAILABLE: extract('creditOrigination.scoring.statuses.UNAVAILABLE'),
  NOT_APPLICABLE: extract('creditOrigination.scoring.statuses.NOT_APPLICABLE'),
  PAUSED: extract('creditOrigination.scoring.paused'),
  INVALID_EVIDENCE: extract('creditOrigination.scoring.statuses.INVALID_EVIDENCE'),
  POLICY_UNRESOLVED: extract('creditOrigination.scoring.statuses.POLICY_UNRESOLVED')
};

export const CUSTOMER_PROFILE_LABELS = {
  NATURAL_PERSON: extract('labels.heading.Natural Person'),
  SOLE_PROPRIETORSHIP: extract('creditOrigination.profiles.SOLE_PROPRIETORSHIP'),
  LEGAL_ENTITY: extract('labels.heading.Legal Entity')
};

export const SCORE_OUTCOME_LABELS = {
  PRE_APPROVED: extract('creditOrigination.scoring.outcomes.PRE_APPROVED'),
  HUMAN_REVIEW: extract('creditOrigination.scoring.outcomes.HUMAN_REVIEW'),
  REJECTED: extract('creditOrigination.statuses.REJECTED')
};

export const CRM_SYNC_LABELS: Record<string, string> = {
  AVAILABLE: extract('creditOrigination.sync.available'),
  MISSING: extract('creditOrigination.sync.missing'),
  STALE: extract('creditOrigination.sync.stale'),
  UNAVAILABLE: extract('creditOrigination.unavailable')
};

export const DECISION_LABELS: Record<string, { label: string; stage: string }> = {
  CREDIT_BUREAU_AUTHORIZATION: {
    label: extract('creditOrigination.timeline.bureauAuthorization'),
    stage: 'PARAMETRIC_SCORE'
  },
  HUMAN_REVIEW: { label: SCORE_OUTCOME_LABELS.HUMAN_REVIEW, stage: 'CREDIT_ANALYSIS' },
  AML_DECISION: { label: extract('creditOrigination.timeline.amlDecision'), stage: 'CREDIT_ANALYSIS' },
  ONBOARDING_APPROVAL: { label: extract('creditOrigination.timeline.onboardingApproval'), stage: 'ONBOARDING' },
  COMMITTEE_DECISION: { label: extract('creditOrigination.timeline.committeeDecision'), stage: 'APPROVAL' }
};

export const AGING_LABELS: Record<string, string> = {
  ON_TIME: extract('creditOrigination.aging.statuses.ON_TIME'),
  STALLED: extract('creditOrigination.aging.statuses.STALLED'),
  UNKNOWN: extract('creditOrigination.aging.statuses.UNKNOWN'),
  NOT_APPLICABLE: extract('creditOrigination.aging.statuses.NOT_APPLICABLE')
};

export const ENTRY_SOURCE_LABELS: Record<string, string> = {
  m_credit_origination_stage_event: extract('creditOrigination.aging.sources.STAGE_EVENT'),
  'm_prospect_registration.created_on_utc': extract('creditOrigination.aging.sources.PROSPECT_REGISTRATION'),
  PRIOR_STAGE_COMPLETION: extract('creditOrigination.aging.sources.PRIOR_STAGE_COMPLETION'),
  STAGE_REOPENED: extract('creditOrigination.aging.sources.STAGE_REOPENED')
};

/** System sources published by CreditOriginationStageDerivation. Event rows can also carry provider text. */
const EVIDENCE_SOURCE_LABELS: Record<string, string> = {
  ...ENTRY_SOURCE_LABELS,
  m_prospect_registration: ENTRY_SOURCE_LABELS['m_prospect_registration.created_on_utc'],
  'm_prospect_registration.registration_status': ENTRY_SOURCE_LABELS['m_prospect_registration.created_on_utc'],
  'm_client.status_enum,m_client.activation_date': extract('labels.inputs.Client Status'),
  m_client_kyc_verification: STAGE_LABELS['COMPLIANCE'],
  'm_client_kyc_verification,m_client_kyc_decision': STAGE_LABELS['COMPLIANCE'],
  'm_loan.loan_status_id,m_loan.approvedon_date': STAGE_LABELS['APPROVAL'],
  'm_loan.disbursedon_date': extract('labels.inputs.Disbursement Date'),
  'm_loan.loan_status_id,m_loan_transaction': extract('labels.inputs.Loan Account')
};

export function evidenceSourceLabel(source: string): string | null {
  return Object.hasOwn(EVIDENCE_SOURCE_LABELS, source) ? EVIDENCE_SOURCE_LABELS[source] : null;
}

export function loanStatusLabel(status: string): string {
  // The plugin sends the Fineract LoanStatus enum name. Resolve it through the existing Fineract labels.
  const code = `loanStatusType.${status.trim().toLowerCase().replaceAll('_', '.')}`;
  const label = statusLabelKey('loan', code);
  return label === UNKNOWN_STATUS_LABEL_KEY ? (statusLabelKey('loan', status) ?? label) : label;
}

export function sourceStatusLabel(status: string): string {
  const code = status.trim().toUpperCase().replaceAll(' ', '_');
  if (code === 'SUBMITTED') return extract('labels.text.Submitted');
  if (code === 'DECLINED') return STATUS_LABELS['REJECTED'];
  if (code === 'IN_REVIEW') return COMPONENT_STATUS_LABELS['IN_PROGRESS'];
  if (Object.hasOwn(STATUS_LABELS, code)) return STATUS_LABELS[code];
  if (Object.hasOwn(COMPONENT_STATUS_LABELS, code)) return COMPONENT_STATUS_LABELS[code];
  const label = loanStatusLabel(status);
  return label === UNKNOWN_STATUS_LABEL_KEY ? stageStatusLabel(null) : label;
}

export function stageLabel(code: string | null | undefined): string {
  return STAGE_LABELS[code ?? ''] ?? extract('creditOrigination.unknownStage');
}

export function stageStatusLabel(status: string | null | undefined): string {
  return status && Object.hasOwn(STATUS_LABELS, status)
    ? STATUS_LABELS[status]
    : extract('creditOrigination.statuses.UNKNOWN');
}

export function statusClass(status: string | null | undefined): string {
  return `co-status-${(status ?? 'unknown').toLowerCase().replace(/[^a-z0-9-]/g, '-')}`;
}
