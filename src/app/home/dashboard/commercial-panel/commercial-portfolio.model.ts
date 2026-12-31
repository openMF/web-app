/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditFileIndexSummary,
  CreditOriginationApplication,
  CreditOriginationRegulatory,
  CreditOriginationStage,
  CreditOriginationStageCode,
  CreditOriginationStageStatus,
  isCount,
  isPositiveId,
  isRecord,
  isStageCode,
  normalizeApplication,
  normalizeCreditOriginationStage,
  normalizeFileIndexSummary,
  normalizeLocalDate,
  normalizeOffer,
  normalizeRegulatory,
  normalizeTimestamp,
  stringOrNull
} from 'app/loans/models/credit-origination-board.model';
import {
  CREDIT_COMMERCIAL_PORTFOLIO_MAX_QUERY_LENGTH,
  CREDIT_PORTFOLIO_AGING_CODES,
  CreditOriginationDashboardQuery,
  CreditPortfolioAging,
  normalizeCreditOriginationDashboard
} from 'app/loans/models/credit-origination-dashboard.model';

export const SCORE_BUCKETS = [
  { key: 'preApproved', outcome: 'PRE_APPROVED', range: '80–100' },
  { key: 'humanReview', outcome: 'HUMAN_REVIEW', range: '60–79' },
  { key: 'rejected', outcome: 'REJECTED', range: '0–59' },
  { key: 'notFinalized', outcome: 'notFinalized', range: '' }
] as const;

type ScoreBucket = (typeof SCORE_BUCKETS)[number]['key'];

export type CommercialStageCode = Exclude<CreditOriginationStageCode, 'RECOVERY'>;
/** Backend traffic light: NONE (action today), YELLOW 1–5, ORANGE 6–10, RED > 10 days, UNKNOWN, NOT_APPLICABLE. */
export type PortfolioAging = CreditPortfolioAging;
/** Rows of the full portfolio come from WEB-1670; rows of the overdue scope from the WEB-1669 dashboard. */
export type PortfolioScope = 'portfolio' | 'overdue';

/** The selectable inactivity categories. "All" omits the aging parameter. */
export const PORTFOLIO_AGING_CATEGORIES = [
  'YELLOW',
  'ORANGE',
  'RED'
] as const satisfies readonly PortfolioAging[];

const COMMERCIAL_STAGE_CODES = CREDIT_ORIGINATION_STAGE_CODES.filter(
  (code): code is CommercialStageCode => code !== 'RECOVERY'
);

export interface PortfolioQuery extends CreditOriginationDashboardQuery {
  search: string;
  executiveId: number | null;
  stage: CommercialStageCode | null;
  aging: PortfolioAging | null;
  agingOrder: 'ASC' | 'DESC';
}

export interface PortfolioFilterOption {
  id: number | string;
  name: string;
}

export interface PortfolioPendingItem {
  code: string | null;
  status: string | null;
  reason: string | null;
  source: string | null;
  recordedOn: string | null;
}

export interface PortfolioApplication {
  key: string;
  applicationId: string | null;
  creditApplicationId: number | null;
  clientId: number | null;
  loanAccountNo: string | null;
  customerName: string | null;
  customerProfile: string | null;
  officeId: number | null;
  officeName: string | null;
  productId: number | null;
  productName: string | null;
  currentStage: CreditOriginationStageCode;
  currentStageStatus: string | null;
  executive: string | null;
  executiveId: number | null;
  progress: Partial<Record<CommercialStageCode, CreditOriginationStageStatus>> | null;
  crmStatus: string | null;
  crmSync: string | null;
  pendingReason: string | null;
  pendingItems: PortfolioPendingItem[];
  finalScore: number | null;
  lastActionOn: string | null;
  responsibleParty: string | null;
  daysInactive: number | null;
  aging: PortfolioAging;
  outcome: string | null;
  /** From the onboarding entry to today, or to the disbursement. */
  daysInOrigination: number | null;
  disbursedOn: string | null;
  /** What the backend reports while the score is not final. It is never shown as the result. */
  provisional: { points: number | null; outcome: string | null } | null;
  /** Origination stopped because the commitments take 30% of the income or more. */
  paused: boolean;
  offeredOn: string | null;
  /** Null on plugin versions before WEB-1840, like the two fields after it. */
  application: CreditOriginationApplication | null;
  regulatory: CreditOriginationRegulatory | null;
  fileIndexSummary: CreditFileIndexSummary | null;
  /** Types of the required documents that no source reports. They name no document of the customer. */
  missingDocuments: string[];
}

/**
 * Regulatory totals of every application matching the filters. `unknown` counts what no source system reports; it is
 * never part of the complete, missing or not applicable counts. A card is null when its totals do not add up.
 */
export interface PortfolioRegulatorySummary {
  fileIndex: {
    total: number;
    complete: number;
    missingItems: number;
    unknown: number;
    missingDocuments: number;
  } | null;
  updatedBureau: {
    total: number;
    renewals: number;
    restructurings: number;
    satisfied: number;
    missingConsultation: number;
    missingAuthorization: number;
    unknown: number;
    blockedBeforeProposal: number;
    typeUnknown: number;
  } | null;
  c0441: {
    effectiveFrom: string | null;
    legalEntities: number;
    applicable: number;
    complete: number;
    incomplete: number;
    dataUnknown: number;
    beforeEffectiveDate: number;
    otherCreditClass: number;
    applicabilityUnknown: number;
    profileUnknown: number;
  } | null;
}

interface PortfolioStage {
  code: CreditOriginationStageCode;
  count: number;
  /** Applications disbursed in the reporting period (Disbursement only, full portfolio only). */
  completed: number | null;
  conversionRate: number | null;
  attention: number | null;
  atRisk: number | null;
  overdue: number | null;
  /** Applications that a regulatory rule keeps from Proposal or Won. */
  blocked: number | null;
  eventsOnly: boolean;
}

export type PortfolioAgingCounts = Record<Exclude<PortfolioAging, 'NOT_APPLICABLE'>, number>;

export interface CommercialPortfolio {
  scope: PortfolioScope;
  activeApplications: number;
  overdue: number;
  /** Every matching application, including those disbursed in the period (full portfolio only). */
  totalApplications: number | null;
  disbursedInPeriod: number | null;
  agingCounts: PortfolioAgingCounts | null;
  period: { from: string; to: string } | null;
  cycleTimeDays: number | null;
  medianCycleTimeDays: number | null;
  /** Applications stopped by their payment capacity. */
  paused: number | null;
  /** Null on plugin versions before WEB-1840 and for the overdue scope. */
  regulatory: PortfolioRegulatorySummary | null;
  actionRequiredRate: number | null;
  tenDayCompliance: number | null;
  slaCompliance: number | null;
  scores: Record<ScoreBucket, number | null>;
  stages: PortfolioStage[];
  rows: PortfolioApplication[];
  executives: PortfolioFilterOption[];
  crmStatus: string | null;
  crmStaleCount: number | null;
  total: number;
}

export interface PortfolioTimelineEntry {
  type: string;
  stage: string | null;
  subject: string | null;
  status: string | null;
  decision: string | null;
  actor: string | null;
  timestamp: string | null;
  reason: string | null;
  source: string | null;
  /** A decision a person recorded, also when this client does not know its type. */
  humanDecision: boolean;
}

export interface PortfolioDetail {
  stages: CreditOriginationStage[];
  finalScore: number | null;
  outcome: string | null;
  encryptedFileRoute: (string | number)[] | null;
  timeline: PortfolioTimelineEntry[];
  /** More than the newest 500 recorded events exist (history only). */
  truncated: boolean;
  /** Twenty CRM freshness of the history (history only). */
  crmSync: string | null;
}

const idOrNull = (value: unknown) => (isPositiveId(value) ? value : null);
const countOrNull = (value: unknown) => (isCount(value) ? value : null);
const finiteOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const ratioOrNull = (value: unknown) => {
  const percent = finiteOrNull(value);
  return percent !== null && percent >= 0 && percent <= 100 ? percent / 100 : null;
};
const isAging = (value: unknown): value is PortfolioAging =>
  CREDIT_PORTFOLIO_AGING_CODES.includes(value as PortfolioAging);
const isCommercialStage = (value: unknown): value is CommercialStageCode =>
  COMMERCIAL_STAGE_CODES.includes(value as CommercialStageCode);

export function isLegacyPortfolio(value: unknown, query: CreditOriginationDashboardQuery): boolean {
  return (
    isRecord(value) && !('inactiveThresholdDays' in value) && normalizeCreditOriginationDashboard(value, query) !== null
  );
}

/** A page of a paginated response, consistent with the request that produced it. */
function readPage(value: unknown, query: CreditOriginationDashboardQuery): unknown[] | null {
  if (!isRecord(value) || !isCount(value.totalFilteredRecords) || !Array.isArray(value.pageItems)) return null;
  const expected = Math.min(query.limit, Math.max(0, value.totalFilteredRecords - query.offset));
  return value.pageItems.length === expected ? value.pageItems : null;
}

function uniqueRows(items: unknown[], read: (item: unknown) => PortfolioApplication | null) {
  const rows = items.map(read);
  if (rows.some((row) => !row) || new Set(rows.map((row) => row?.key)).size !== rows.length) return null;
  return rows as PortfolioApplication[];
}

function readOverdueApplication(value: unknown): PortfolioApplication | null {
  if (!isRecord(value) || !isStageCode(value.currentStage)) return null;
  const creditApplicationId = idOrNull(value.creditApplicationId);
  const applicationId = stringOrNull(value.applicationId)?.trim() || null;
  if (!creditApplicationId && !applicationId) return null;
  const days = countOrNull(value.daysSinceLastAction);
  const lastActionOn = normalizeTimestamp(value.lastActionOn);
  const daysInactive = value.trafficLight === 'RED' && days !== null && days > 10 && lastActionOn ? days : null;
  return {
    key: creditApplicationId ? `loan:${creditApplicationId}` : `crm:${applicationId}`,
    applicationId,
    creditApplicationId,
    clientId: idOrNull(value.clientId),
    loanAccountNo: null,
    customerName: stringOrNull(value.customerName),
    customerProfile: stringOrNull(value.customerProfile),
    officeId: idOrNull(value.officeId),
    officeName: null,
    productId: idOrNull(value.productId),
    productName: null,
    currentStage: value.currentStage,
    currentStageStatus: stringOrNull(value.currentStageStatus),
    executive: stringOrNull(value.responsibleStaffName),
    executiveId: idOrNull(value.responsibleStaffId),
    progress: null,
    crmStatus: null,
    crmSync: null,
    pendingReason: null,
    pendingItems: [],
    finalScore: null,
    lastActionOn,
    responsibleParty: stringOrNull(value.responsibleParty),
    daysInactive,
    aging: daysInactive === null ? 'UNKNOWN' : 'RED',
    outcome: stringOrNull(value.scoreOutcome),
    daysInOrigination: null,
    disbursedOn: null,
    provisional: null,
    paused: false,
    offeredOn: null,
    application: null,
    regulatory: null,
    fileIndexSummary: null,
    missingDocuments: []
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
  const items = readPage(page, query);
  if (
    !items ||
    !isCount(summary.activeApplications) ||
    !isCount(summary.stalledRedApplications) ||
    page.totalFilteredRecords !== summary.stalledRedApplications ||
    summary.stalledRedApplications > summary.activeApplications
  )
    return null;

  const rows = uniqueRows(items, readOverdueApplication);
  if (!rows) return null;
  const stages = new Map<CreditOriginationStageCode, PortfolioStage>();
  for (const stage of value.stages) {
    if (!isRecord(stage) || !isStageCode(stage.code) || !isCount(stage.applicationCount) || stages.has(stage.code)) {
      return null;
    }
    stages.set(stage.code, {
      code: stage.code,
      count: stage.applicationCount,
      completed: null,
      conversionRate: null,
      attention: null,
      atRisk: countOrNull(stage.stalledOrangeApplicationCount),
      overdue: countOrNull(stage.stalledRedApplicationCount),
      blocked: null,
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
    scope: 'overdue',
    // Recovery is part of the WEB-1669 aggregate and follows the eight commercial stages.
    activeApplications: summary.activeApplications - recovery.count,
    overdue: summary.stalledRedApplications,
    totalApplications: null,
    disbursedInPeriod: null,
    agingCounts: null,
    period: null,
    cycleTimeDays: null,
    medianCycleTimeDays: null,
    paused: null,
    regulatory: null,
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
    rows,
    crmStatus: isRecord(value.crmSync) ? stringOrNull(value.crmSync.status) : null,
    crmStaleCount: null,
    total: page.totalFilteredRecords as number
  };
}

function readProgress(value: unknown): PortfolioApplication['progress'] | undefined {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !Array.isArray(value.stages)) return undefined;
  const progress: Partial<Record<CommercialStageCode, CreditOriginationStageStatus>> = {};
  for (const stage of value.stages) {
    if (!isRecord(stage) || !isCommercialStage(stage.code) || typeof stage.status !== 'string') return undefined;
    if (stage.code in progress) return undefined;
    progress[stage.code] = stage.status as CreditOriginationStageStatus;
  }
  return progress;
}

function readPendingItems(value: unknown): PortfolioPendingItem[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const items: PortfolioPendingItem[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    items.push({
      code: stringOrNull(item.code),
      status: stringOrNull(item.status),
      reason: stringOrNull(item.reason),
      source: stringOrNull(item.source),
      recordedOn: normalizeTimestamp(item.recordedOn)
    });
  }
  return items;
}

/**
 * One WEB-1670 portfolio application. A CRM-only application has no Fineract loan or client; it keeps its
 * CRM Application ID as its identity and is never addressed by a loan route.
 */
function readFullApplication(value: unknown): PortfolioApplication | null {
  if (!isRecord(value) || !isCommercialStage(value.currentStage)) return null;
  const references = isRecord(value.references) ? value.references : {};
  const aging = isRecord(value.aging) ? value.aging : null;
  if (!aging || !isAging(aging.trafficLight)) return null;
  const creditApplicationId = idOrNull(references.loanId);
  const applicationId = stringOrNull(value.applicationId)?.trim() || null;
  if (!creditApplicationId && !applicationId) return null;
  const progress = readProgress(value.progress);
  const pendingItems = readPendingItems(value.pendingItems);
  if (progress === undefined || pendingItems === null) return null;
  const executive = isRecord(value.executive) ? value.executive : {};
  const scoring = isRecord(value.score) ? value.score : null;
  const score = scoring?.state === 'FINALIZED' ? scoring : null;
  const finalScore = countOrNull(score?.finalScore);
  return {
    key: creditApplicationId ? `loan:${creditApplicationId}` : `crm:${applicationId}`,
    applicationId,
    creditApplicationId,
    clientId: idOrNull(references.clientId),
    loanAccountNo: stringOrNull(references.loanAccountNo),
    customerName: stringOrNull(value.customerName),
    customerProfile: stringOrNull(value.customerProfile),
    officeId: idOrNull(value.officeId),
    officeName: stringOrNull(value.officeName),
    productId: idOrNull(value.productId),
    productName: stringOrNull(value.productName),
    currentStage: value.currentStage,
    currentStageStatus: stringOrNull(value.stageStatus),
    executive: stringOrNull(executive.name),
    executiveId: idOrNull(executive.staffId),
    progress,
    crmStatus: stringOrNull(value.crmStatus),
    crmSync: isRecord(value.crmSync) ? stringOrNull(value.crmSync.status) : null,
    pendingReason: pendingItems.find((item) => item.reason)?.reason ?? null,
    pendingItems,
    finalScore: finalScore !== null && finalScore <= 100 ? finalScore : null,
    lastActionOn: normalizeTimestamp(aging.lastActionOn),
    responsibleParty: stringOrNull(value.responsibleUser),
    daysInactive: countOrNull(aging.daysSinceLastAction),
    aging: aging.trafficLight,
    outcome: score ? stringOrNull(score.outcome) : null,
    daysInOrigination: countOrNull(aging.daysInOrigination),
    disbursedOn: normalizeLocalDate(aging.disbursedOn),
    provisional:
      scoring && !score
        ? { points: countOrNull(scoring.accumulatedPoints), outcome: stringOrNull(scoring.projectedOutcome) }
        : null,
    paused: scoring?.progressionPaused === true,
    offeredOn: normalizeOffer(scoring?.depositOfferEvent)?.occurredOn ?? null,
    application: normalizeApplication(value.application),
    regulatory: normalizeRegulatory(value.regulatory),
    fileIndexSummary: normalizeFileIndexSummary(value.fileIndexSummary),
    missingDocuments:
      isRecord(value.fileIndexSummary) && Array.isArray(value.fileIndexSummary.missingDocuments)
        ? value.fileIndexSummary.missingDocuments.filter((code): code is string => typeof code === 'string')
        : []
  };
}

function readAgingCounts(value: unknown): PortfolioAgingCounts | null {
  if (!isRecord(value)) return null;
  const counts = {
    NONE: value.none,
    YELLOW: value.yellow,
    ORANGE: value.orange,
    RED: value.red,
    UNKNOWN: value.unknown
  };
  return Object.values(counts).every(isCount) ? (counts as PortfolioAgingCounts) : null;
}

/** The named counts of a record, or null when one of them is missing. */
function readCounts<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> | null {
  return isRecord(value) && keys.every((key) => isCount(value[key]))
    ? (Object.fromEntries(
        keys.map((key) => [
          key,
          value[key]
        ])
      ) as Record<K, number>)
    : null;
}

/** Shows a card only when its parts add up and it covers the same applications as the metrics. */
function readRegulatorySummary(value: unknown, totalApplications: number): PortfolioRegulatorySummary | null {
  if (!isRecord(value)) return null;
  const file = readCounts(value.fileIndex, [
    'total',
    'complete',
    'missingItems',
    'unknown',
    'missingDocuments'
  ]);
  const bureau = readCounts(value.updatedBureau, [
    'total',
    'renewals',
    'restructurings',
    'satisfied',
    'missingConsultation',
    'missingAuthorization',
    'unknown',
    'blockedBeforeProposal',
    'typeUnknown'
  ]);
  const c0441 = readCounts(value.c0441, [
    'legalEntities',
    'applicable',
    'complete',
    'incomplete',
    'dataUnknown',
    'beforeEffectiveDate',
    'otherCreditClass',
    'applicabilityUnknown',
    'profileUnknown'
  ]);
  return {
    fileIndex:
      file &&
      file.total === totalApplications &&
      file.complete + file.missingItems + file.unknown === file.total &&
      file.missingDocuments >= file.missingItems
        ? file
        : null,
    updatedBureau:
      bureau &&
      bureau.renewals + bureau.restructurings === bureau.total &&
      bureau.satisfied + bureau.missingConsultation + bureau.missingAuthorization + bureau.unknown === bureau.total &&
      bureau.blockedBeforeProposal <= bureau.total &&
      bureau.total + bureau.typeUnknown <= totalApplications
        ? bureau
        : null,
    c0441:
      c0441 &&
      c0441.complete + c0441.incomplete + c0441.dataUnknown === c0441.applicable &&
      c0441.applicable + c0441.beforeEffectiveDate + c0441.otherCreditClass + c0441.applicabilityUnknown ===
        c0441.legalEntities &&
      c0441.legalEntities + c0441.profileUnknown <= totalApplications
        ? {
            ...c0441,
            effectiveFrom: isRecord(value.c0441) ? normalizeLocalDate(value.c0441.effectiveFrom) : null
          }
        : null
  };
}

function readFullStage(value: unknown, order: number): PortfolioStage | null {
  if (
    !isRecord(value) ||
    value.code !== COMMERCIAL_STAGE_CODES[order] ||
    !isCount(value.applications) ||
    !isCount(value.completed) ||
    !isCount(value.yellow) ||
    !isCount(value.orange) ||
    !isCount(value.red)
  ) {
    return null;
  }
  const conversion = isRecord(value.conversion) ? value.conversion : {};
  return {
    code: COMMERCIAL_STAGE_CODES[order],
    count: value.applications,
    completed: value.code === 'DISBURSEMENT' ? value.completed : null,
    conversionRate: ratioOrNull(conversion.percent),
    attention: value.yellow,
    atRisk: value.orange,
    overdue: value.red,
    blocked: countOrNull(value.blocked),
    eventsOnly: false
  };
}

/**
 * WEB-1670 BE-01 commercial portfolio, with the regulatory follow-up of WEB-1840. Every metric covers the whole
 * authorized population matching the request's filters, never the page. A response computed for other filters, or
 * whose page contradicts its total, is rejected rather than shown.
 */
export function readFullPortfolio(value: unknown, query: PortfolioQuery): CommercialPortfolio | null {
  if (!isRecord(value) || value.inactiveThresholdDays !== 10 || !isRecord(value.filters)) return null;
  const filters = value.filters;
  const search = query.search.trim().slice(0, CREDIT_COMMERCIAL_PORTFOLIO_MAX_QUERY_LENGTH);
  if (
    (filters.q ?? '') !== search ||
    (filters.officeId ?? null) !== (query.officeId ?? null) ||
    (filters.executiveId ?? null) !== (query.executiveId ?? null) ||
    (filters.productId ?? null) !== (query.productId ?? null) ||
    (filters.customerProfile ?? null) !== (query.customerProfile ?? null) ||
    (filters.stage ?? null) !== (query.stage ?? null) ||
    (filters.aging ?? null) !== (query.aging ?? null) ||
    filters.sortOrder !== query.agingOrder
  ) {
    return null;
  }

  const metrics = value.metrics;
  const page = value.applications;
  const items = readPage(page, query);
  if (
    !items ||
    !isRecord(metrics) ||
    !isCount(metrics.totalApplications) ||
    !isCount(metrics.inOrigination) ||
    !isCount(metrics.disbursedInPeriod) ||
    metrics.inOrigination + metrics.disbursedInPeriod !== metrics.totalApplications ||
    (page as Record<string, unknown>).totalFilteredRecords !== metrics.totalApplications ||
    !Array.isArray(value.stages) ||
    value.stages.length !== COMMERCIAL_STAGE_CODES.length
  ) {
    return null;
  }
  const agingCounts = readAgingCounts(metrics.aging);
  const stages = value.stages.map(readFullStage);
  if (
    !agingCounts ||
    Object.values(agingCounts).reduce((sum, count) => sum + count, 0) !== metrics.inOrigination ||
    stages.some((stage) => !stage)
  ) {
    return null;
  }
  const rows = uniqueRows(items, readFullApplication);
  if (!rows) return null;

  const rule = isRecord(metrics.tenDayRule) ? metrics.tenDayRule : {};
  const cycle = isRecord(metrics.cycleTime) ? metrics.cycleTime : {};
  const actionRequired = isRecord(metrics.actionRequired) ? metrics.actionRequired : {};
  const scores = isRecord(metrics.scoreDistribution) ? metrics.scoreDistribution : {};
  const averageDays = finiteOrNull(cycle.averageDays);
  const medianDays = finiteOrNull(cycle.medianDays);
  const period = isRecord(value.period)
    ? { from: normalizeLocalDate(value.period.from), to: normalizeLocalDate(value.period.to) }
    : null;
  const sync = isRecord(value.crmSync) ? value.crmSync : {};
  return {
    scope: 'portfolio',
    activeApplications: metrics.inOrigination,
    overdue: agingCounts.RED,
    totalApplications: metrics.totalApplications,
    disbursedInPeriod: metrics.disbursedInPeriod,
    agingCounts,
    period: period?.from && period.to ? { from: period.from, to: period.to } : null,
    cycleTimeDays: averageDays !== null && averageDays >= 0 ? averageDays : null,
    medianCycleTimeDays: medianDays !== null && medianDays >= 0 ? medianDays : null,
    paused: countOrNull(metrics.pausedForPaymentCapacity),
    regulatory: readRegulatorySummary(value.regulatory, metrics.totalApplications),
    actionRequiredRate: ratioOrNull(actionRequired.percent),
    tenDayCompliance: ratioOrNull(rule.compliancePercent),
    // Stays null with availability UNDEFINED until the business-hour SLA is defined.
    slaCompliance: ratioOrNull(metrics.businessHourSlaCompliance),
    scores: {
      preApproved: countOrNull(scores.preApproved),
      humanReview: countOrNull(scores.humanReview),
      rejected: countOrNull(scores.rejected),
      notFinalized: countOrNull(scores.notScored)
    },
    stages: stages as PortfolioStage[],
    rows,
    executives: [],
    crmStatus: stringOrNull(sync.status),
    crmStaleCount: countOrNull(sync.staleCount),
    total: metrics.totalApplications
  };
}

function decisionEntries(value: unknown): PortfolioTimelineEntry[] {
  return (Array.isArray(value) ? value : []).flatMap((decision): PortfolioTimelineEntry[] =>
    isRecord(decision) && typeof decision.type === 'string'
      ? [
          {
            type: decision.type,
            stage: stringOrNull(decision.stage),
            subject: null,
            status: null,
            decision: stringOrNull(decision.decision),
            actor: stringOrNull(decision.responsibleUser),
            timestamp: normalizeTimestamp(decision.decidedAt),
            reason: stringOrNull(decision.reason),
            source: stringOrNull(decision.source),
            humanDecision: true
          }
        ]
      : []
  );
}

const newestFirst = (a: PortfolioTimelineEntry, b: PortfolioTimelineEntry) =>
  (b.timestamp ? Date.parse(b.timestamp) : Number.MIN_SAFE_INTEGER) -
  (a.timestamp ? Date.parse(a.timestamp) : Number.MIN_SAFE_INTEGER);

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
  return {
    stages: stages as CreditOriginationStage[],
    finalScore: score !== null && score <= 100 ? score : null,
    outcome: stringOrNull(finalized?.outcome),
    encryptedFileRoute: null,
    timeline: decisionEntries(value.humanDecisions).sort(newestFirst),
    truncated: false,
    crmSync: null
  };
}

/**
 * Recorded origination history (WEB-1670 BE-01) of the selected application: stage, score-component, Fineract
 * lifecycle and Twenty CRM events plus human decisions, newest first. Score and stages stay on the row.
 */
export function readPortfolioHistory(
  value: unknown,
  row: Pick<PortfolioApplication, 'creditApplicationId' | 'applicationId'>
): PortfolioDetail | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.events) ||
    (row.creditApplicationId
      ? value.creditApplicationId !== row.creditApplicationId
      : value.applicationId !== row.applicationId)
  ) {
    return null;
  }
  const events: PortfolioTimelineEntry[] = [];
  for (const event of value.events) {
    if (!isRecord(event) || typeof event.type !== 'string') return null;
    events.push({
      type: event.type,
      stage: stringOrNull(event.stage),
      subject: stringOrNull(event.subject),
      status: stringOrNull(event.status),
      decision: null,
      actor: stringOrNull(event.actorName),
      timestamp: normalizeTimestamp(event.occurredOn),
      reason: stringOrNull(event.reason),
      source: stringOrNull(event.source),
      humanDecision: event.type === 'CRM_HUMAN_DECISION'
    });
  }
  return {
    stages: [],
    finalScore: null,
    outcome: null,
    encryptedFileRoute: null,
    // The backend also lists every CRM human decision as a CRM_HUMAN_DECISION event; humanDecisions only adds
    // one when a bounded (truncated) event list left it out.
    timeline: [
      ...events,
      ...decisionEntries(value.humanDecisions).filter(
        (decision) =>
          !events.some(
            (event) =>
              event.type === 'CRM_HUMAN_DECISION' &&
              event.subject === decision.type &&
              event.timestamp === decision.timestamp
          )
      )
    ].sort(newestFirst),
    truncated: value.truncated === true,
    crmSync: isRecord(value.crmSync) ? stringOrNull(value.crmSync.status) : null
  };
}
