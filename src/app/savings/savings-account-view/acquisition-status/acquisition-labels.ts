/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

import type {
  AcquisitionCrmState,
  AcquisitionDocument,
  AcquisitionEventType,
  AcquisitionFileIndexEntry,
  AcquisitionJourneyStageStatus,
  AcquisitionRequirement,
  AcquisitionSource,
  AcquisitionSourceStatus,
  AcquisitionStageCode,
  AcquisitionTransaction
} from '../../models/acquisition-board.model';

export const NOT_AVAILABLE = extract('acquisition.notAvailable');

export type Tone = 'completed' | 'current' | 'pending' | 'blocked' | 'yellow' | 'orange' | 'red';

export interface Chip {
  tone: Tone;
  icon: string;
  label: string;
}

/** Business order of the journey. The backend array order is not trusted. */
export const JOURNEY_STAGES: { code: AcquisitionStageCode; label: string }[] = [
  { code: 'ONBOARDING', label: extract('acquisition.journeyStages.ONBOARDING') },
  { code: 'COMPLIANCE', label: extract('acquisition.journeyStages.COMPLIANCE') },
  { code: 'APPROVAL', label: extract('acquisition.journeyStages.APPROVAL') },
  { code: 'ACTIVATION', label: extract('acquisition.journeyStages.ACTIVATION') },
  { code: 'DEPOSIT', label: extract('acquisition.journeyStages.DEPOSIT') },
  { code: 'WITHDRAWAL', label: extract('acquisition.journeyStages.WITHDRAWAL') }
];

export const STAGE_STATUS_CHIPS: Record<AcquisitionJourneyStageStatus, Chip> = {
  COMPLETED: { tone: 'completed', icon: 'check', label: extract('acquisition.statuses.COMPLETED') },
  CURRENT: { tone: 'current', icon: 'autorenew', label: extract('acquisition.statuses.CURRENT') },
  ACTION_REQUIRED: { tone: 'orange', icon: 'warning_amber', label: extract('acquisition.actionRequired') },
  PENDING: { tone: 'pending', icon: 'schedule', label: extract('acquisition.statuses.PENDING') },
  BLOCKED: { tone: 'blocked', icon: 'block', label: extract('acquisition.statuses.BLOCKED') },
  CANCELLED: { tone: 'blocked', icon: 'cancel', label: extract('acquisition.statuses.CANCELLED') },
  UNAVAILABLE: { tone: 'pending', icon: 'help_outline', label: extract('acquisition.statuses.UNKNOWN') }
};

export const SOURCE_LABELS: Record<AcquisitionSource, string> = {
  TWENTY_CRM: extract('acquisition.sources.TWENTY_CRM'),
  MIFOS_X: extract('acquisition.sources.MIFOS_X'),
  TWENTY_CRM_AND_MIFOS_X: extract('acquisition.sources.TWENTY_CRM_AND_MIFOS_X')
};

export const SOURCE_STATUS_CHIPS: Record<AcquisitionSourceStatus, Chip> = {
  AVAILABLE: { tone: 'completed', icon: 'sync', label: extract('acquisition.sync.statuses.AVAILABLE') },
  STALE: { tone: 'orange', icon: 'sync_problem', label: extract('acquisition.sync.statuses.STALE') },
  UNAVAILABLE: { tone: 'red', icon: 'cloud_off', label: extract('acquisition.sync.statuses.UNAVAILABLE') },
  NOT_LINKED: { tone: 'pending', icon: 'link_off', label: extract('acquisition.sync.statuses.NOT_LINKED') },
  AMBIGUOUS: { tone: 'orange', icon: 'call_split', label: extract('acquisition.sync.statuses.AMBIGUOUS') }
};

export const CRM_STATE_LABELS: Record<AcquisitionCrmState, string> = {
  NEW: extract('acquisition.crmStates.NEW'),
  DATA_CAPTURED: extract('acquisition.crmStates.DATA_CAPTURED'),
  IDENTIFICATION_AND_TAX_DOCUMENTS: extract('acquisition.crmStates.IDENTIFICATION_AND_TAX_DOCUMENTS'),
  UNDER_VERIFICATION: extract('acquisition.crmStates.UNDER_VERIFICATION'),
  ACTION_REQUIRED: extract('acquisition.actionRequired'),
  VERIFIED: extract('acquisition.crmStates.VERIFIED'),
  COMPLIANCE_REVIEW: extract('acquisition.crmStates.COMPLIANCE_REVIEW'),
  HUMAN_REVIEW: extract('acquisition.crmStates.HUMAN_REVIEW'),
  PROPOSAL: extract('acquisition.crmStates.PROPOSAL'),
  CONFIRMATION: extract('acquisition.crmStates.CONFIRMATION'),
  WON: extract('acquisition.crmStates.WON'),
  LOST: extract('acquisition.crmStates.LOST'),
  UNKNOWN: NOT_AVAILABLE
};

/** Savings account statuses as `SavingsAccountStatusType` names them. */
export const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  SUBMITTED_AND_PENDING_APPROVAL: extract('acquisition.accountStatuses.SUBMITTED_AND_PENDING_APPROVAL'),
  APPROVED: extract('acquisition.accountStatuses.APPROVED'),
  ACTIVE: extract('acquisition.accountStatuses.ACTIVE'),
  TRANSFER_IN_PROGRESS: extract('acquisition.accountStatuses.TRANSFER_IN_PROGRESS'),
  TRANSFER_ON_HOLD: extract('acquisition.accountStatuses.TRANSFER_ON_HOLD'),
  WITHDRAWN_BY_APPLICANT: extract('acquisition.accountStatuses.WITHDRAWN_BY_APPLICANT'),
  REJECTED: extract('acquisition.accountStatuses.REJECTED'),
  CLOSED: extract('acquisition.accountStatuses.CLOSED'),
  PRE_MATURE_CLOSURE: extract('acquisition.accountStatuses.PRE_MATURE_CLOSURE'),
  MATURED: extract('acquisition.accountStatuses.MATURED')
};

export const LEGAL_FORM_LABELS = {
  PERSON: extract('acquisition.legalForms.PERSON'),
  ENTITY: extract('acquisition.legalForms.ENTITY')
};

export const DOCUMENT_LABELS: Record<AcquisitionDocument, string> = {
  IDENTIFICATION: extract('acquisition.documents.IDENTIFICATION'),
  TAX_CERTIFICATE: extract('acquisition.documents.TAX_CERTIFICATE'),
  PROOF_OF_ADDRESS: extract('acquisition.documents.PROOF_OF_ADDRESS'),
  BANK_STATEMENTS: extract('acquisition.documents.BANK_STATEMENTS'),
  INTERNAL_CONTROL_APPROVAL: extract('acquisition.documents.INTERNAL_CONTROL_APPROVAL'),
  SIGNED_CONTRACT: extract('acquisition.documents.SIGNED_CONTRACT'),
  ACCOUNT_RECORD: extract('acquisition.documents.ACCOUNT_RECORD')
};

const OPTIONAL: Chip = {
  tone: 'pending',
  icon: 'remove',
  label: extract('acquisition.requirementStatuses.OPTIONAL')
};
const NOT_YET_REQUIRED: Chip = {
  tone: 'pending',
  icon: 'schedule',
  label: extract('acquisition.requirementStatuses.NOT_YET_REQUIRED')
};
export const UNKNOWN_CHIP: Chip = { tone: 'pending', icon: 'help_outline', label: NOT_AVAILABLE };

export const REQUIREMENT_CHIPS: Record<AcquisitionRequirement['status'], Chip> = {
  VALIDATED: { tone: 'completed', icon: 'check', label: extract('acquisition.requirementStatuses.VALIDATED') },
  PENDING_VALIDATION: {
    tone: 'current',
    icon: 'schedule',
    label: extract('acquisition.requirementStatuses.PENDING_VALIDATION')
  },
  ACTION_REQUIRED: { tone: 'orange', icon: 'warning_amber', label: extract('acquisition.actionRequired') },
  OPTIONAL,
  NOT_YET_REQUIRED,
  UNAVAILABLE: UNKNOWN_CHIP
};

export const FILE_ENTRY_CHIPS: Record<AcquisitionFileIndexEntry['status'], Chip> = {
  INDEXED: { tone: 'completed', icon: 'check', label: extract('acquisition.fileIndex.statuses.INDEXED') },
  MISSING: { tone: 'red', icon: 'error_outline', label: extract('acquisition.fileIndex.statuses.MISSING') },
  NOT_YET_REQUIRED,
  OPTIONAL,
  UNKNOWN: UNKNOWN_CHIP
};

export const FILE_SYSTEM_LABELS: Record<NonNullable<AcquisitionFileIndexEntry['system']>, string> = {
  DIDIT: extract('acquisition.fileIndex.systems.DIDIT'),
  SYNTAGE: extract('acquisition.fileIndex.systems.SYNTAGE'),
  CREDIT_BUREAU: extract('acquisition.fileIndex.systems.CREDIT_BUREAU'),
  MIFIEL: extract('acquisition.fileIndex.systems.MIFIEL'),
  MIFOS_X: SOURCE_LABELS.MIFOS_X,
  REPOSITORY: extract('acquisition.fileIndex.systems.REPOSITORY')
};

export const EVENT_LABELS: Record<AcquisitionEventType, string> = {
  COMMERCIAL_REGISTRATION: extract('acquisition.journeyStages.ONBOARDING'),
  OFFER_ACCEPTED: extract('acquisition.events.OFFER_ACCEPTED'),
  DATA_CAPTURED: extract('acquisition.crmStates.DATA_CAPTURED'),
  DOCUMENTS_RECEIVED: extract('acquisition.events.DOCUMENTS_RECEIVED'),
  VERIFICATION_STARTED: extract('acquisition.crmStates.UNDER_VERIFICATION'),
  DOCUMENT_VALIDATED: extract('acquisition.events.DOCUMENT_VALIDATED'),
  ACTION_REQUIRED: extract('acquisition.actionRequired'),
  FILE_VERIFIED: extract('acquisition.crmStates.VERIFIED'),
  COMPLIANCE_REVIEW: extract('acquisition.crmStates.COMPLIANCE_REVIEW'),
  HUMAN_REVIEW: extract('acquisition.crmStates.HUMAN_REVIEW'),
  PROPOSAL: extract('acquisition.crmStates.PROPOSAL'),
  APPROVAL: extract('acquisition.events.APPROVAL'),
  CONFIRMATION: extract('acquisition.crmStates.CONFIRMATION'),
  WON: extract('acquisition.crmStates.WON'),
  LOST: extract('acquisition.crmStates.LOST'),
  ACCOUNT_ACTIVATED: extract('acquisition.events.ACCOUNT_ACTIVATED'),
  FIRST_DEPOSIT: extract('acquisition.journeyStages.DEPOSIT'),
  WITHDRAWAL: extract('acquisition.journeyStages.WITHDRAWAL')
};

export const CHANNEL_LABELS: Record<NonNullable<AcquisitionTransaction['channel']>, string> = {
  TELLER: extract('acquisition.operations.channels.TELLER'),
  ACCOUNT_TRANSFER: extract('acquisition.operations.channels.ACCOUNT_TRANSFER')
};

/**
 * Groups the thousands of an exact backend decimal without turning it into a floating point number. Trailing zeros
 * beyond `minimumFraction` digits are left out; significant digits never are.
 */
export function formatExactAmount(amount: string, minimumFraction = 0): string {
  const [
    whole,
    fraction = ''
  ] = amount.split('.');
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const digits = fraction.replace(/0+$/, '').padEnd(minimumFraction, '0');
  return digits ? `${groupedWhole}.${digits}` : groupedWhole;
}

/** An amount in its currency, or null when the backend does not know it: a missing amount is never zero. */
export function money(amount: string | null | undefined, currencyCode: string | null | undefined): string | null {
  return amount
    ? [
        currencyCode,
        formatExactAmount(amount, 2)
      ]
        .filter(Boolean)
        .join(' ')
    : null;
}
