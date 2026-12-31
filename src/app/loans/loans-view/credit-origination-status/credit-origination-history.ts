/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

import type { PortfolioTimelineEntry } from 'app/home/dashboard/commercial-panel/commercial-portfolio.model';
import { COMPONENT_LABELS, DECISION_LABELS, sourceStatusLabel } from './credit-origination-labels';

/** One recorded event. `kind` is a translation key that may name the stage. */
export interface CreditOriginationTimelineEntry {
  on: string | null;
  /** `on` is a date without a time. */
  isDate?: boolean;
  kind: string;
  stage: string;
  subject?: string | null;
  status?: string | null;
  source?: string | null;
  actor?: string | number | null;
  decision?: string | null;
  reason?: string | null;
  humanDecision?: boolean;
}

/** Event types of the history endpoint, with the labels the commercial portfolio already uses. */
const EVENT_LABELS: Record<string, string> = {
  STAGE_EVENT: extract('commercialPortfolio.events.STAGE_EVENT'),
  SCORE_COMPONENT_EVENT: extract('commercialPortfolio.events.SCORE_COMPONENT_EVENT'),
  PROSPECT_REGISTERED: extract('commercialPortfolio.events.PROSPECT_REGISTERED'),
  LOAN_SUBMITTED: extract('commercialPortfolio.events.LOAN_SUBMITTED'),
  LOAN_APPROVED: extract('commercialPortfolio.events.LOAN_APPROVED'),
  LOAN_DISBURSED: extract('commercialPortfolio.events.LOAN_DISBURSED'),
  CRM_STAGE_ENTERED: extract('commercialPortfolio.events.CRM_STAGE_ENTERED'),
  CRM_STAGE_COMPLETED: extract('commercialPortfolio.events.CRM_STAGE_COMPLETED'),
  CRM_STAGE_ACTION: extract('commercialPortfolio.events.CRM_STAGE_ACTION'),
  CRM_SCORE_COMPONENT: extract('commercialPortfolio.events.CRM_SCORE_COMPONENT'),
  CRM_DEPOSIT_OFFER: extract('commercialPortfolio.events.CRM_DEPOSIT_OFFER')
};

/** Loan dates of Fineract. Every other event has a time. */
const DATE_EVENTS = new Set([
  'LOAN_SUBMITTED',
  'LOAN_APPROVED',
  'LOAN_DISBURSED'
]);

/** The labels of one event of the history endpoint, shared by the board and the commercial portfolio. */
export function historyEntry(event: PortfolioTimelineEntry): CreditOriginationTimelineEntry {
  if (event.humanDecision) {
    // The history names a decision either as the event itself or as the subject of a CRM_HUMAN_DECISION event.
    const type = event.type === 'CRM_HUMAN_DECISION' ? (event.subject ?? '') : event.type;
    const decision = Object.hasOwn(DECISION_LABELS, type) ? DECISION_LABELS[type] : null;
    return {
      on: event.timestamp,
      kind: decision?.label ?? extract('creditOrigination.timeline.humanDecision'),
      stage: event.stage ?? decision?.stage ?? '',
      decision: event.decision ?? event.status,
      actor: event.actor,
      source: event.source,
      reason: event.reason,
      humanDecision: true
    };
  }
  return {
    on: event.timestamp,
    isDate: DATE_EVENTS.has(event.type),
    kind: Object.hasOwn(EVENT_LABELS, event.type)
      ? EVENT_LABELS[event.type]
      : extract('creditOrigination.timeline.recordedEvent'),
    stage: event.stage ?? '',
    subject: event.subject && Object.hasOwn(COMPONENT_LABELS, event.subject) ? COMPONENT_LABELS[event.subject] : null,
    status: event.status ? sourceStatusLabel(event.status) : null,
    actor: event.actor,
    source: event.source,
    reason: event.reason
  };
}
