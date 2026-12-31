/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import {
  APPLICATION_TYPE_LABELS,
  COMPONENT_STATUS_LABELS,
  CreditOriginationBadge,
  certificationBadge,
  retentionBadge
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { environment } from 'environments/environment';
import { maskClientName } from '../onboarding-board/onboarding-pipeline.model';
import { FileFilter, FILE_FILTERS } from './regulatory-file.model';

/** The name of a customer, masked where the deployment hides client data. */
export function shownName(name: string | null): string | null {
  return name && environment.complianceHideClientData ? maskClientName(name) : name;
}

/** Translation keys for the codes of the regulatory endpoints. An unknown code is shown as not verified. */

const NOT_VERIFIED: CreditOriginationBadge = {
  label: extract('creditOrigination.guidance.notVerified'),
  status: 'unknown'
};
const NOT_APPLICABLE: CreditOriginationBadge = {
  label: COMPONENT_STATUS_LABELS['NOT_APPLICABLE'],
  status: 'unknown'
};

const CREDIT_STATUSES: Record<string, CreditOriginationBadge> = {
  IN_ORIGINATION: { label: extract('commercialPortfolio.inOrigination'), status: 'current' },
  WON: { label: extract('filesRetention.creditStatuses.WON'), status: 'completed' },
  ACTIVE: { label: extract('filesRetention.creditStatuses.ACTIVE'), status: 'current' },
  SETTLED: { label: extract('filesRetention.creditStatuses.SETTLED'), status: 'completed' },
  OVERPAID: { label: extract('labels.status.Overpaid'), status: 'pending' },
  WRITTEN_OFF: { label: extract('creditOrigination.statuses.WRITTEN_OFF'), status: 'rejected' },
  RESCHEDULED: { label: extract('filesRetention.creditStatuses.RESCHEDULED'), status: 'pending' },
  NOT_GRANTED: { label: extract('filesRetention.creditStatuses.NOT_GRANTED'), status: 'unknown' }
};

const COMPLETE: CreditOriginationBadge = { label: extract('filesRetention.complete'), status: 'completed' };
const INCOMPLETE: CreditOriginationBadge = {
  label: extract('creditOrigination.regulatory.incomplete'),
  status: 'pending'
};

const INDEX_STATUSES: Record<string, CreditOriginationBadge> = { COMPLETE, MISSING_ITEMS: INCOMPLETE };

const LEGAL_HOLDS: Record<string, CreditOriginationBadge> = {
  YES: { label: extract('labels.buttons.Yes'), status: 'pending' },
  NO: { label: extract('labels.buttons.No'), status: 'unknown' }
};

const C0441_STATUSES: Record<string, CreditOriginationBadge> = {
  APPLICABLE: { label: extract('filesRetention.applicable'), status: 'current' },
  COMPLETE,
  INCOMPLETE,
  NOT_APPLICABLE
};

const DEADLINE_STATUSES: Record<string, CreditOriginationBadge> = {
  UPCOMING: { label: extract('filesRetention.deadlineStatuses.UPCOMING'), status: 'current' },
  DUE: { label: extract('filesRetention.deadlineStatuses.DUE'), status: 'pending' },
  OVERDUE: { label: extract('filesRetention.deadlineStatuses.OVERDUE'), status: 'rejected' },
  FULFILLED_ON_TIME: { label: extract('filesRetention.deadlineStatuses.FULFILLED_ON_TIME'), status: 'completed' },
  FULFILLED_LATE: { label: extract('filesRetention.deadlineStatuses.FULFILLED_LATE'), status: 'pending' },
  NOT_APPLICABLE
};

const DEADLINE_REASONS: Record<string, CreditOriginationBadge> = {
  NOT_DEFINED: { label: extract('filesRetention.toBeDefined'), status: 'unknown' },
  DUE_DATE_NOT_DEFINED: { label: extract('filesRetention.dueDateToBeDefined'), status: 'unknown' }
};

const SUBMISSION_STATUSES: Record<string, CreditOriginationBadge> = {
  NOT_YET_APPLICABLE: { label: extract('creditOrigination.regulatory.notYetApplicable'), status: 'unknown' },
  PERIOD_OPEN: { label: extract('filesRetention.submissionStatuses.PERIOD_OPEN'), status: 'current' },
  SUBMISSION_PENDING: { label: extract('filesRetention.submissionStatuses.SUBMISSION_PENDING'), status: 'pending' },
  SUBMITTED_ON_TIME: { label: extract('filesRetention.submissionStatuses.SUBMITTED_ON_TIME'), status: 'completed' },
  SUBMITTED_LATE: { label: extract('filesRetention.submissionStatuses.SUBMITTED_LATE'), status: 'pending' },
  OVERDUE: DEADLINE_STATUSES['OVERDUE'],
  EVIDENCE_UNAVAILABLE: { label: extract('filesRetention.submissionStatuses.EVIDENCE_UNAVAILABLE'), status: 'unknown' }
};

const RECIPIENTS: Record<string, string> = {
  CNBV: 'CNBV',
  FEDERATION_SUPERVISORY_COMMITTEE: extract('filesRetention.supervisoryCommittee')
};

/** Why Mifos X refuses to delete the documents of a credit. */
const DELETION_BLOCKS: Record<string, string> = {
  LEGAL_HOLD: extract('filesRetention.deletion.LEGAL_HOLD'),
  LEGAL_HOLD_UNKNOWN: extract('filesRetention.deletion.LEGAL_HOLD_UNKNOWN'),
  RETENTION_ACTIVE: extract('filesRetention.deletion.RETENTION_ACTIVE'),
  RETENTION_UNKNOWN: extract('filesRetention.deletion.RETENTION_UNKNOWN'),
  OBLIGATIONS_NOT_TERMINATED: extract('filesRetention.deletion.OBLIGATIONS_NOT_TERMINATED')
};

/** Events of the history endpoint. A CRM decision is named by its own description. */
const EVENTS: Record<string, string> = {
  STAGE_EVENT: extract('commercialPortfolio.events.STAGE_EVENT'),
  PROSPECT_STAGE_EVENT: extract('commercialPortfolio.events.STAGE_EVENT'),
  SCORE_COMPONENT_EVENT: extract('commercialPortfolio.events.SCORE_COMPONENT_EVENT'),
  PROSPECT_REGISTRATION: extract('commercialPortfolio.events.PROSPECT_REGISTERED'),
  LOAN_SUBMITTED: extract('commercialPortfolio.events.LOAN_SUBMITTED'),
  LOAN_APPROVED: extract('commercialPortfolio.events.LOAN_APPROVED'),
  LOAN_DISBURSED: extract('commercialPortfolio.events.LOAN_DISBURSED'),
  LOAN_CLOSED: extract('filesRetention.loanClosed'),
  CRM_STAGE_ENTERED: extract('commercialPortfolio.events.CRM_STAGE_ENTERED'),
  CRM_STAGE_COMPLETED: extract('commercialPortfolio.events.CRM_STAGE_COMPLETED'),
  CRM_STAGE_ACTION: extract('commercialPortfolio.events.CRM_STAGE_ACTION'),
  CRM_SCORE_COMPONENT: extract('commercialPortfolio.events.CRM_SCORE_COMPONENT')
};

/** The status each filter of the list selects. */
const FILTER_BADGES: Record<FileFilter, (code: string) => CreditOriginationBadge> = {
  creditStatus: (code) => known(CREDIT_STATUSES, code, NOT_VERIFIED),
  completeness: (code) => known(INDEX_STATUSES, code, NOT_VERIFIED),
  certification: certificationBadge,
  retentionStatus: retentionBadge,
  legalHold: (code) => known(LEGAL_HOLDS, code, NOT_VERIFIED),
  c0441: (code) => known(C0441_STATUSES, code, NOT_VERIFIED)
};

export const FILTER_LABELS: Record<FileFilter, string> = {
  creditStatus: extract('filesRetention.filters.creditStatus'),
  completeness: extract('creditOrigination.fileIndex.title'),
  certification: extract('filesRetention.certificates'),
  retentionStatus: extract('creditOrigination.regulatory.retention.title'),
  legalHold: extract('creditOrigination.regulatory.retention.legalHold'),
  c0441: extract('creditOrigination.regulatory.c0441.title')
};

function known<T>(labels: Record<string, T>, code: string | null | undefined, fallback: T): T {
  return code && Object.hasOwn(labels, code) ? labels[code] : fallback;
}

export const fileBadge = (filter: FileFilter, code: string): CreditOriginationBadge => FILTER_BADGES[filter](code);

export const filterOptions = (filter: FileFilter): { code: string; label: string }[] =>
  FILE_FILTERS[filter].map((code) => ({ code, label: fileBadge(filter, code).label }));

export const deadlineBadge = (status: string, reason: string | null): CreditOriginationBadge =>
  known(DEADLINE_STATUSES, status, null) ?? known(DEADLINE_REASONS, reason, NOT_VERIFIED);

export const submissionBadge = (status: string): CreditOriginationBadge =>
  known(SUBMISSION_STATUSES, status, NOT_VERIFIED);

export const recipientLabel = (code: string): string => known(RECIPIENTS, code, NOT_VERIFIED.label);

export const applicationTypeLabel = (code: string | null): string | null => known(APPLICATION_TYPE_LABELS, code, null);

export const deletionBlockLabel = (code: string | null): string | null =>
  code ? known(DELETION_BLOCKS, code, DELETION_BLOCKS['RETENTION_UNKNOWN']) : null;

export const eventLabel = (type: string): string | null => known(EVENTS, type, null);
