/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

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
  REJECTED: extract('creditOrigination.statuses.REJECTED'),
  BLOCKED: extract('creditOrigination.statuses.BLOCKED'),
  FAILED: extract('creditOrigination.statuses.FAILED'),
  CANCELLED: extract('creditOrigination.statuses.CANCELLED'),
  WITHDRAWN: extract('creditOrigination.statuses.WITHDRAWN'),
  WRITTEN_OFF: extract('creditOrigination.statuses.WRITTEN_OFF')
};

export const COMPONENT_LABELS: Record<string, string> = {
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
  UNAVAILABLE: extract('creditOrigination.scoring.statuses.UNAVAILABLE')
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

export function stageLabel(code: string | null | undefined): string {
  return STAGE_LABELS[code ?? ''] ?? extract('creditOrigination.unknownStage');
}

export function stageStatusLabel(status: string | null | undefined): string {
  return STATUS_LABELS[status ?? ''] ?? extract('creditOrigination.statuses.UNKNOWN');
}

export function statusClass(status: string | null | undefined): string {
  return `co-status-${(status ?? 'unknown').toLowerCase().replace(/[^a-z0-9-]/g, '-')}`;
}
