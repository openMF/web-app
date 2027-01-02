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
  UPDATED_BUREAU: extract('creditOrigination.bureau.title'),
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

/** What each score component is measured against. The backend applies these rules; the board only states them. */
export const SCORE_RULE_LABELS: Record<string, string> = {
  IDENTITY: extract('creditOrigination.scoring.rules.IDENTITY'),
  LEGAL_DOCUMENTATION: extract('creditOrigination.scoring.rules.LEGAL_DOCUMENTATION'),
  CREDIT_BUREAU: extract('creditOrigination.scoring.rules.CREDIT_BUREAU'),
  PAYMENT_CAPACITY: extract('creditOrigination.scoring.rules.PAYMENT_CAPACITY'),
  SYNTAGE: extract('creditOrigination.scoring.rules.SYNTAGE'),
  SAT: extract('creditOrigination.scoring.rules.SAT'),
  RUG: extract('creditOrigination.scoring.rules.INFORMATIVE'),
  RPC: extract('creditOrigination.scoring.rules.INFORMATIVE')
};

export const APPLICATION_TYPE_LABELS: Record<string, string> = {
  NEW: extract('creditOrigination.application.types.NEW'),
  RENEWAL: extract('creditOrigination.application.types.RENEWAL'),
  RESTRUCTURING: extract('creditOrigination.application.types.RESTRUCTURING')
};

const NOT_VERIFIED = extract('creditOrigination.guidance.notVerified');

/** A status of the regulatory rules or the file index, with the palette class it is shown in. */
export interface CreditOriginationBadge {
  label: string;
  status: 'completed' | 'pending' | 'rejected' | 'current' | 'unknown';
}

const UNKNOWN_BADGE: CreditOriginationBadge = { label: NOT_VERIFIED, status: 'unknown' };
const NOT_APPLICABLE_BADGE: CreditOriginationBadge = {
  label: COMPONENT_STATUS_LABELS['NOT_APPLICABLE'],
  status: 'unknown'
};

const BUREAU_BADGES: Record<string, CreditOriginationBadge> = {
  NOT_APPLICABLE: NOT_APPLICABLE_BADGE,
  SATISFIED: { label: COMPONENT_STATUS_LABELS['COMPLETED'], status: 'completed' },
  MISSING_CONSULTATION: { label: extract('creditOrigination.bureau.missingConsultation'), status: 'rejected' },
  MISSING_AUTHORIZATION: { label: extract('creditOrigination.bureau.missingAuthorization'), status: 'rejected' }
};

const BUREAU_REASON_LABELS: Record<string, string> = {
  NO_CONSULTATION: extract('creditOrigination.bureau.reasons.NO_CONSULTATION'),
  CONSULTED_BEFORE_APPLICATION: extract('creditOrigination.bureau.reasons.CONSULTED_BEFORE_APPLICATION'),
  CONSULTED_FOR_ANOTHER_APPLICATION: extract('creditOrigination.bureau.reasons.CONSULTED_FOR_ANOTHER_APPLICATION'),
  AUTHORIZATION_NOT_RECORDED: extract('creditOrigination.bureau.reasons.AUTHORIZATION_NOT_RECORDED'),
  APPLICATION_DATE_UNKNOWN: extract('creditOrigination.bureau.reasons.APPLICATION_DATE_UNKNOWN'),
  APPLICATION_TYPE_UNKNOWN: extract('creditOrigination.bureau.reasons.APPLICATION_TYPE_UNKNOWN')
};

const REQUIREMENT_BADGES: Record<string, CreditOriginationBadge> = {
  COMPLETE: { label: COMPONENT_STATUS_LABELS['COMPLETED'], status: 'completed' },
  INCOMPLETE: { label: extract('creditOrigination.regulatory.incomplete'), status: 'pending' },
  NOT_APPLICABLE: NOT_APPLICABLE_BADGE
};

const BLOCK_BADGES: Record<string, CreditOriginationBadge> = {
  PROPOSAL: { label: extract('creditOrigination.regulatory.blocksProposal'), status: 'rejected' },
  WON: { label: extract('creditOrigination.regulatory.blocksWon'), status: 'pending' }
};

const RETENTION_BADGES: Record<string, CreditOriginationBadge> = {
  NOT_STARTED: { label: extract('creditOrigination.regulatory.retention.notStarted'), status: 'unknown' },
  ACTIVE: { label: extract('creditOrigination.regulatory.retention.active'), status: 'current' },
  PERIOD_ENDED: { label: extract('creditOrigination.regulatory.retention.periodEnded'), status: 'completed' }
};

const REGULATORY_REASON_LABELS: Record<string, string> = {
  CUSTOMER_PROFILE: extract('creditOrigination.regulatory.reasons.CUSTOMER_PROFILE'),
  CREDIT_CLASS: extract('creditOrigination.regulatory.reasons.CREDIT_CLASS'),
  BEFORE_EFFECTIVE_DATE: extract('creditOrigination.regulatory.reasons.BEFORE_EFFECTIVE_DATE'),
  CUSTOMER_PROFILE_UNKNOWN: extract('creditOrigination.regulatory.reasons.CUSTOMER_PROFILE_UNKNOWN'),
  CREDIT_CLASS_UNKNOWN: extract('creditOrigination.regulatory.reasons.CREDIT_CLASS_UNKNOWN'),
  EVENT_DATE_UNKNOWN: extract('creditOrigination.regulatory.reasons.EVENT_DATE_UNKNOWN'),
  DATA_STATUS_UNKNOWN: extract('creditOrigination.regulatory.reasons.DATA_STATUS_UNKNOWN'),
  DATA_INCOMPLETE: extract('creditOrigination.regulatory.reasons.DATA_INCOMPLETE'),
  MICROCREDIT_CLASSIFICATION_UNKNOWN: extract(
    'creditOrigination.regulatory.reasons.MICROCREDIT_CLASSIFICATION_UNKNOWN'
  ),
  FILE_INDEX_UNKNOWN: extract('creditOrigination.fileIndex.unknown'),
  NO_LOAN: extract('creditOrigination.regulatory.reasons.NO_LOAN'),
  NO_CREDIT_GRANTED: extract('creditOrigination.regulatory.reasons.NO_CREDIT_GRANTED'),
  WRITTEN_OFF: extract('creditOrigination.regulatory.reasons.WRITTEN_OFF'),
  BALANCE_OWED_TO_CLIENT: extract('creditOrigination.regulatory.reasons.BALANCE_OWED_TO_CLIENT'),
  OBLIGATIONS_OUTSTANDING: extract('creditOrigination.regulatory.reasons.OBLIGATIONS_OUTSTANDING'),
  TERMINATION_DATE_UNKNOWN: extract('creditOrigination.regulatory.reasons.TERMINATION_DATE_UNKNOWN'),
  RETAIN_UNTIL_BELOW_MINIMUM: extract('creditOrigination.regulatory.reasons.RETAIN_UNTIL_BELOW_MINIMUM'),
  LEGAL_HOLD_UNKNOWN: extract('creditOrigination.regulatory.reasons.LEGAL_HOLD_UNKNOWN')
};

const EXTENSION_REASON_LABELS: Record<string, string> = {
  AUDIT: extract('creditOrigination.regulatory.retention.extensions.AUDIT'),
  LITIGATION: extract('creditOrigination.regulatory.retention.extensions.LITIGATION'),
  PROCEEDING: extract('creditOrigination.regulatory.retention.extensions.PROCEEDING')
};

const FILE_DOCUMENT_LABELS: Record<string, string> = {
  IDENTIFICATION: extract('creditOrigination.fileIndex.documents.IDENTIFICATION'),
  PROOF_OF_ADDRESS: extract('creditOrigination.fileIndex.documents.PROOF_OF_ADDRESS'),
  TAX_CERTIFICATE: extract('creditOrigination.fileIndex.documents.TAX_CERTIFICATE'),
  BANK_STATEMENTS: COMPONENT_LABELS['BANK_STATEMENTS'],
  LEGAL_DOCUMENTATION: COMPONENT_LABELS['LEGAL_DOCUMENTATION'],
  PREVIOUS_LOAN: extract('creditOrigination.fileIndex.documents.PREVIOUS_LOAN'),
  BUREAU_CONSULTATION: extract('creditOrigination.fileIndex.documents.BUREAU_CONSULTATION'),
  PAYMENT_CAPACITY_ANALYSIS: extract('creditOrigination.fileIndex.documents.PAYMENT_CAPACITY_ANALYSIS'),
  SYNTAGE_SCORE: COMPONENT_LABELS['SYNTAGE'],
  SAT_OPINION: extract('creditOrigination.fileIndex.documents.SAT_OPINION'),
  VERIFICATION_VISIT: extract('creditOrigination.fileIndex.documents.VERIFICATION_VISIT'),
  COMMITTEE_DECISION: DECISION_LABELS['COMMITTEE_DECISION'].label,
  SIGNED_CONTRACT: extract('creditOrigination.fileIndex.documents.SIGNED_CONTRACT'),
  NATIVE_LOAN: extract('creditOrigination.fileIndex.documents.NATIVE_LOAN')
};

/** Product names are not translated. */
const FILE_SYSTEM_LABELS: Record<string, string> = {
  DIDIT: 'DIDIT',
  SYNTAGE: 'Syntage',
  CREDIT_BUREAU: COMPONENT_LABELS['CREDIT_BUREAU'],
  MIFIEL: 'Mifiel',
  MIFOS_X: 'Mifos X',
  REPOSITORY: extract('creditOrigination.fileIndex.repository')
};

const FILE_STATUS_BADGES: Record<string, CreditOriginationBadge> = {
  INDEXED: { label: extract('creditOrigination.fileIndex.statuses.INDEXED'), status: 'completed' },
  MISSING: { label: extract('creditOrigination.fileIndex.statuses.MISSING'), status: 'rejected' },
  NOT_YET_REQUIRED: { label: extract('creditOrigination.fileIndex.statuses.NOT_YET_REQUIRED'), status: 'unknown' },
  OPTIONAL: { label: extract('creditOrigination.scoring.optional'), status: 'unknown' }
};

const FILE_INDEX_BADGES: Record<string, CreditOriginationBadge> = {
  COMPLETE: { label: extract('creditOrigination.fileIndex.complete'), status: 'completed' },
  MISSING_ITEMS: { label: extract('creditOrigination.fileIndex.missing'), status: 'rejected' }
};

/** NOM-151 certificate of an indexed document. The records of a system need none. */
const CERTIFICATION_BADGES: Record<string, CreditOriginationBadge> = {
  CERTIFIED: { label: extract('creditOrigination.fileIndex.certification.CERTIFIED'), status: 'completed' },
  MISSING: { label: extract('creditOrigination.fileIndex.certification.MISSING'), status: 'rejected' },
  NOT_APPLICABLE: NOT_APPLICABLE_BADGE
};

export const CONSULTATION_LABELS: Record<string, string> = {
  CNBV: 'CNBV',
  INTERNAL_AUDIT: extract('creditOrigination.fileIndex.consultation.INTERNAL_AUDIT'),
  AUTHORIZED_PERSONNEL: extract('creditOrigination.fileIndex.consultation.AUTHORIZED_PERSONNEL')
};

function known<T>(labels: Record<string, T>, code: string | null | undefined, fallback: T): T {
  return code && Object.hasOwn(labels, code) ? labels[code] : fallback;
}

export const bureauBadge = (status: string): CreditOriginationBadge => known(BUREAU_BADGES, status, UNKNOWN_BADGE);

export const bureauReasonLabel = (reason: string | null): string | null => known(BUREAU_REASON_LABELS, reason, null);

/** What a rule blocks comes first; otherwise its own status. */
export function requirementBadge(status: string, blocks: string | null = null): CreditOriginationBadge {
  return known(BLOCK_BADGES, blocks, null) ?? known(REQUIREMENT_BADGES, status, UNKNOWN_BADGE);
}

export const retentionBadge = (status: string): CreditOriginationBadge =>
  known(RETENTION_BADGES, status, UNKNOWN_BADGE);

export const regulatoryReasonLabel = (reason: string | null): string | null =>
  known(REGULATORY_REASON_LABELS, reason, null);

/** The only reason a server rule writes into the history; every other one is the text a person recorded. */
export const historyReasonLabel = (reason: string | null | undefined): string | null =>
  reason === 'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME' ? extract('creditOrigination.scoring.capacityPause') : null;

export const extensionReasonLabel = (reason: string | null): string | null =>
  known(EXTENSION_REASON_LABELS, reason, null);

export const fileDocumentLabel = (document: string): string =>
  known(FILE_DOCUMENT_LABELS, document, extract('creditOrigination.fileIndex.unknownDocument'));

export const fileSystemLabel = (system: string | null): string | null => known(FILE_SYSTEM_LABELS, system, null);

export const fileStatusBadge = (status: string): CreditOriginationBadge =>
  known(FILE_STATUS_BADGES, status, UNKNOWN_BADGE);

/** Completeness of a file index. The label of MISSING_ITEMS takes the count of missing documents. */
export const fileIndexBadge = (status: string | null | undefined): CreditOriginationBadge =>
  known(FILE_INDEX_BADGES, status, UNKNOWN_BADGE);

export const certificationBadge = (status: string): CreditOriginationBadge =>
  known(CERTIFICATION_BADGES, status, UNKNOWN_BADGE);

export const consultationLabel = (category: string): string => known(CONSULTATION_LABELS, category, NOT_VERIFIED);

export const componentLabel = (code: string): string =>
  known(COMPONENT_LABELS, code, extract('creditOrigination.scoring.unknownComponent'));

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
  'm_loan.loan_status_id,m_loan_transaction': extract('labels.inputs.Loan Account'),
  m_loan: extract('labels.inputs.Loan Account'),
  TWENTY_CRM: extract('operations.sources.TWENTY_CRM'),
  TWENTY_CRM_TIMELINE: extract('operations.sources.TWENTY_CRM')
};

/** Statuses of a credit Opportunity in Twenty CRM. */
const CRM_STATUS_LABELS: Record<string, string> = {
  NEW: extract('enrollmentStatus.crmStatuses.NEW'),
  DATA_CAPTURED: extract('enrollmentStatus.crmStatuses.DATA_COLLECTED'),
  IDENTIFICATION_AND_TAX_DOCUMENTS: extract('enrollmentStatus.crmStatuses.IDENTIFICATION_AND_TAX_DOCUMENTS'),
  UNDER_VERIFICATION: extract('enrollmentStatus.crmStatuses.UNDER_VERIFICATION'),
  VERIFIED: extract('enrollmentStatus.crmStatuses.VERIFIED'),
  BUREAU_CONSULTED: extract('creditOrigination.crmStatuses.BUREAU_CONSULTED'),
  SCORE_EVALUATION: extract('creditOrigination.crmStatuses.SCORE_EVALUATION'),
  ACTION_REQUIRED: extract('enrollmentStatus.crmStatuses.ACTION_REQUIRED'),
  HUMAN_REVIEW: extract('enrollmentStatus.crmStatuses.HUMAN_REVIEW'),
  COMPLIANCE_REVIEW: extract('enrollmentStatus.crmStatuses.COMPLIANCE_REVIEW'),
  COMMITTEE_DECISION: extract('creditOrigination.timeline.committeeDecision'),
  PROPOSAL: extract('creditOrigination.crmStatuses.PROPOSAL'),
  CONFIRMATION: extract('creditOrigination.crmStatuses.CONFIRMATION'),
  WON: extract('enrollmentStatus.crmStatuses.WON'),
  LOST: extract('enrollmentStatus.crmStatuses.LOST')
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
  if (Object.hasOwn(CRM_STATUS_LABELS, code)) return CRM_STATUS_LABELS[code];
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
