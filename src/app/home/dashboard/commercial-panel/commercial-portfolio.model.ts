/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditOriginationStage,
  CreditOriginationStageCode,
  CreditOriginationStageStatus,
  isCount,
  isPositiveId,
  isRecord,
  isStageCode,
  normalizeCreditOriginationStage,
  normalizeTimestamp,
  stringOrNull
} from 'app/loans/models/credit-origination-board.model';
import { CreditOriginationDashboardQuery } from 'app/loans/models/credit-origination-dashboard.model';

export const SCORE_BUCKETS = [
  { key: 'preApproved', outcome: 'PRE_APPROVED', range: '80–100' },
  { key: 'humanReview', outcome: 'HUMAN_REVIEW', range: '60–79' },
  { key: 'rejected', outcome: 'REJECTED', range: '0–59' },
  { key: 'notFinalized', outcome: 'notFinalized', range: '' }
] as const;

type ScoreBucket = (typeof SCORE_BUCKETS)[number]['key'];

export type CommercialStageCode = Exclude<CreditOriginationStageCode, 'RECOVERY'>;
export type PortfolioAging = 'attention' | 'atRisk' | 'overdue' | 'recent' | 'unknown';

export interface PortfolioQuery extends CreditOriginationDashboardQuery {
  search: string;
  executiveId: number | string | null;
  stage: CommercialStageCode | null;
  aging: PortfolioAging | null;
  agingOrder: 'ASC' | 'DESC';
}

export interface PortfolioFilterOption {
  id: number | string;
  name: string;
}

export interface PortfolioApplication {
  key: string;
  applicationId: string | null;
  creditApplicationId: number | null;
  clientId: number | null;
  customerName: string | null;
  customerProfile: string | null;
  officeId: number | null;
  productId: number | null;
  currentStage: CreditOriginationStageCode;
  currentStageStatus: string | null;
  executive: string | null;
  executiveId: number | string | null;
  progress: Partial<Record<CommercialStageCode, CreditOriginationStageStatus>> | null;
  crmStatus: string | null;
  pendingReason: string | null;
  finalScore: number | null;
  lastActionOn: string | null;
  responsibleParty: string | null;
  daysInactive: number | null;
  outcome: string | null;
}

interface PortfolioStage {
  code: CreditOriginationStageCode;
  count: number;
  conversionRate: number | null;
  attention: number | null;
  atRisk: number | null;
  overdue: number | null;
  eventsOnly: boolean;
}

export interface CommercialPortfolio {
  activeApplications: number;
  overdue: number;
  cycleTimeDays: number | null;
  actionRequiredRate: number | null;
  tenDayCompliance: number | null;
  slaCompliance: number | null;
  scores: Record<ScoreBucket, number | null>;
  stages: PortfolioStage[];
  rows: PortfolioApplication[];
  executives: PortfolioFilterOption[];
  crmStatus: string | null;
  total: number;
}

export interface PortfolioDetail {
  stages: CreditOriginationStage[];
  finalScore: number | null;
  outcome: string | null;
  encryptedFileRoute: (string | number)[] | null;
  timeline: {
    type: string;
    decision: string | null;
    actor: string | null;
    timestamp: string | null;
  }[];
}

const idOrNull = (value: unknown) => (isPositiveId(value) ? value : null);
const countOrNull = (value: unknown) => (isCount(value) ? value : null);

export function isLegacyPortfolio(value: unknown): boolean {
  return (
    isRecord(value) &&
    !('inactiveThresholdDays' in value) &&
    isRecord(value.summary) &&
    isCount(value.summary.activeApplications) &&
    Array.isArray(value.stages) &&
    isRecord(value.stalledApplications)
  );
}

function readApplication(value: unknown): PortfolioApplication | null {
  if (!isRecord(value) || !isStageCode(value.currentStage)) return null;
  const creditApplicationId = idOrNull(value.creditApplicationId);
  const applicationId = stringOrNull(value.applicationId)?.trim() || null;
  if (!creditApplicationId && !applicationId) return null;
  const days = countOrNull(value.daysSinceLastAction);
  const lastActionOn = normalizeTimestamp(value.lastActionOn);
  return {
    key: creditApplicationId ? `loan:${creditApplicationId}` : `crm:${applicationId}`,
    applicationId,
    creditApplicationId,
    clientId: idOrNull(value.clientId),
    customerName: stringOrNull(value.customerName),
    customerProfile: stringOrNull(value.customerProfile),
    officeId: idOrNull(value.officeId),
    productId: idOrNull(value.productId),
    currentStage: value.currentStage,
    currentStageStatus: stringOrNull(value.currentStageStatus),
    executive: stringOrNull(value.responsibleStaffName),
    executiveId: idOrNull(value.responsibleStaffId),
    progress: null,
    crmStatus: null,
    pendingReason: null,
    finalScore: null,
    lastActionOn,
    responsibleParty: stringOrNull(value.responsibleParty),
    daysInactive: value.trafficLight === 'RED' && days !== null && days > 10 && lastActionOn ? days : null,
    outcome: stringOrNull(value.scoreOutcome)
  };
}

/** WEB-1669 v1.3 supplies a cohort summary and an overdue page for the same filters. */
export function readCommercialPortfolio(
  value: unknown,
  query: CreditOriginationDashboardQuery
): CommercialPortfolio | null {
  if (
    !isRecord(value) ||
    value.inactiveThresholdDays !== 10 ||
    (value.officeId ?? null) !== (query.officeId ?? null) ||
    (value.productId ?? null) !== (query.productId ?? null) ||
    (value.customerProfile ?? null) !== (query.customerProfile ?? null) ||
    !isRecord(value.summary) ||
    !isRecord(value.stalledApplications) ||
    !Array.isArray(value.stages)
  )
    return null;

  const { summary, stalledApplications: page } = value;
  if (
    !isCount(summary.activeApplications) ||
    !isCount(summary.stalledRedApplications) ||
    !isCount(page.totalFilteredRecords) ||
    page.totalFilteredRecords !== summary.stalledRedApplications ||
    page.totalFilteredRecords > summary.activeApplications ||
    !Array.isArray(page.pageItems) ||
    page.pageItems.length !== Math.min(query.limit, Math.max(0, page.totalFilteredRecords - query.offset))
  )
    return null;

  const rows = page.pageItems.map(readApplication);
  if (rows.some((row) => !row) || new Set(rows.map((row) => row?.key)).size !== rows.length) return null;
  const stages = new Map<CreditOriginationStageCode, PortfolioStage>();
  for (const stage of value.stages) {
    if (!isRecord(stage) || !isStageCode(stage.code) || !isCount(stage.applicationCount) || stages.has(stage.code)) {
      return null;
    }
    stages.set(stage.code, {
      code: stage.code,
      count: stage.applicationCount,
      conversionRate: null,
      attention: null,
      atRisk: countOrNull(stage.stalledOrangeApplicationCount),
      overdue: countOrNull(stage.stalledRedApplicationCount),
      eventsOnly: stage.statusAvailability === 'EVENTS_ONLY'
    });
  }
  const recovery = stages.get('RECOVERY');
  if (
    stages.size !== CREDIT_ORIGINATION_STAGE_CODES.length ||
    !recovery ||
    recovery.count > summary.activeApplications
  ) {
    return null;
  }

  const rule = summary.inactivityRule;
  const tenDayCompliance =
    isRecord(rule) &&
    rule.thresholdDays === 10 &&
    isPositiveId(rule.measured) &&
    isCount(rule.withinThreshold) &&
    rule.withinThreshold <= rule.measured &&
    rule.measured <= summary.activeApplications
      ? rule.withinThreshold / rule.measured
      : null;
  const scores = isRecord(summary.scoreDistribution) ? summary.scoreDistribution : {};
  return {
    // Recovery is part of the WEB-1669 aggregate and follows the eight commercial stages.
    activeApplications: summary.activeApplications - recovery.count,
    overdue: summary.stalledRedApplications,
    cycleTimeDays: null,
    actionRequiredRate: null,
    executives: [],
    tenDayCompliance,
    // v1.3 defines SLA compliance as unavailable pending calibration of business hours.
    slaCompliance: null,
    stages: [...stages.values()],
    scores: {
      preApproved: countOrNull(scores.preApproved),
      humanReview: countOrNull(scores.humanReview),
      rejected: countOrNull(scores.rejected),
      notFinalized: countOrNull(scores.notFinalized)
    },
    rows: rows as PortfolioApplication[],
    crmStatus: isRecord(value.crmSync) ? stringOrNull(value.crmSync.status) : null,
    total: page.totalFilteredRecords
  };
}

export function readPortfolioDetail(value: unknown, row: PortfolioApplication): PortfolioDetail | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.stages) ||
    (row.creditApplicationId
      ? value.creditApplicationId !== row.creditApplicationId
      : value.applicationId !== row.applicationId)
  ) {
    return null;
  }
  const stages = value.stages.map(normalizeCreditOriginationStage);
  if (stages.some((stage) => !stage) || new Set(stages.map((stage) => stage?.code)).size !== stages.length) {
    return null;
  }
  const finalized =
    isRecord(value.parametricScore) && value.parametricScore.state === 'FINALIZED' ? value.parametricScore : null;
  const score = countOrNull(finalized?.finalScore);
  const decisions = Array.isArray(value.humanDecisions) ? value.humanDecisions : [];
  return {
    stages: stages as CreditOriginationStage[],
    finalScore: score !== null && score <= 100 ? score : null,
    outcome: stringOrNull(finalized?.outcome),
    encryptedFileRoute: null,
    timeline: decisions
      .flatMap((decision) =>
        isRecord(decision) && typeof decision.type === 'string'
          ? [
              {
                type: decision.type,
                decision: stringOrNull(decision.decision),
                actor: stringOrNull(decision.responsibleUser),
                timestamp: normalizeTimestamp(decision.decidedAt)
              }
            ]
          : []
      )
      .sort(
        (a, b) =>
          (b.timestamp ? Date.parse(b.timestamp) : Number.MIN_SAFE_INTEGER) -
          (a.timestamp ? Date.parse(a.timestamp) : Number.MIN_SAFE_INTEGER)
      )
  };
}

export function portfolioAging(row: PortfolioApplication): PortfolioAging {
  if (!normalizeTimestamp(row.lastActionOn) || !isCount(row.daysInactive)) return 'unknown';
  if (row.daysInactive > 10) return 'overdue';
  if (row.daysInactive > 5) return 'atRisk';
  return row.daysInactive > 0 ? 'attention' : 'recent';
}
