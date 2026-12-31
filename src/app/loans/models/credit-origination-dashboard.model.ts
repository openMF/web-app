/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditCustomerProfile,
  CreditOriginationSync,
  countOrNull,
  isApplicationId,
  isCreditCustomerProfile,
  CreditOriginationStageCode,
  isCount,
  isPositiveId,
  isRecord,
  isStageCode,
  normalizeLocalDate,
  normalizeOriginationSync,
  normalizeTimestamp,
  stringOrNull
} from './credit-origination-board.model';

/** Backend pagination bounds (CreditOriginationDashboardReadPlatformServiceImpl). */
export const CREDIT_ORIGINATION_DASHBOARD_DEFAULT_LIMIT = 50;
export const CREDIT_ORIGINATION_DASHBOARD_MAX_LIMIT = 200;
export const CREDIT_ORIGINATION_DASHBOARD_MAX_OFFSET = 10_000;

/** The profiles live with the board model; re-exported for dashboard consumers. */
export { CREDIT_CUSTOMER_PROFILES } from './credit-origination-board.model';
export type { CreditCustomerProfile } from './credit-origination-board.model';

/** v1.3 red aging threshold, exclusive. Older endpoints also return orange (8–10 days) rows. */
export const CREDIT_ORIGINATION_RED_STALLED_DAYS = 10;

export interface CreditOriginationDashboardQuery {
  officeId?: number | null;
  productId?: number | null;
  customerProfile?: CreditCustomerProfile | null;
  offset: number;
  limit: number;
}

/** Search length accepted by the commercial portfolio (CreditCommercialPortfolioReadPlatformServiceImpl). */
export const CREDIT_COMMERCIAL_PORTFOLIO_MAX_QUERY_LENGTH = 100;

/** Traffic lights accepted by the commercial portfolio `aging` filter, as the backend assigns them. */
export const CREDIT_PORTFOLIO_AGING_CODES = [
  'NONE',
  'YELLOW',
  'ORANGE',
  'RED',
  'UNKNOWN',
  'NOT_APPLICABLE'
] as const;

export type CreditPortfolioAging = (typeof CREDIT_PORTFOLIO_AGING_CODES)[number];

/** Query of `GET /v2/credit-applications/commercial-portfolio` (WEB-1670 BE-01). */
export interface CreditCommercialPortfolioQuery extends CreditOriginationDashboardQuery {
  q?: string | null;
  executiveId?: number | null;
  stage?: string | null;
  aging?: CreditPortfolioAging | null;
  sortOrder: 'ASC' | 'DESC';
}

export interface CreditOriginationDashboardSummary {
  /** Distinct clients, each resolving to at most one (latest) prospect registration. */
  activeProspects: number;
  activeApplications: number;
  stalledProspects: number;
  stalledApplications: number;
  unknownAgingApplications: number;
  parametricScoreProspects: number;
  parametricScoreApplications: number;
  /** Null until the business defines the formula (availability UNDEFINED). */
  progressRate: number | null;
  progressRateAvailability: string;
  stalledOrangeProspects?: number | null;
  stalledRedProspects?: number | null;
  scoreDistribution?: CreditScoreDistribution | null;
  slaCompliance?: number | null;
  slaComplianceAvailability?: string | null;
  inactivityRule?: CreditInactivityRule | null;
}

/** Active applications attended within the ten-day rule, out of those whose last action is recorded. */
export interface CreditInactivityRule {
  thresholdDays: number;
  withinThreshold: number;
  measured: number;
}

export interface CreditScoreDistribution {
  preApproved: number;
  humanReview: number;
  rejected: number;
  notFinalized: number;
}

export interface CreditOriginationStageDistribution {
  code: CreditOriginationStageCode;
  displayName: string;
  order: number;
  prospectCount: number;
  applicationCount: number;
  stalledProspectCount: number;
  stalledApplicationCount: number;
  stalledOrangeApplicationCount?: number | null;
  stalledRedApplicationCount?: number | null;
  unknownAgingApplicationCount: number;
  statusAvailability: 'DERIVED' | 'EVENTS_ONLY';
}

export interface CreditOriginationStalledApplication {
  prospectId: number | null;
  creditApplicationId: number | null;
  clientId: number | null;
  applicationId?: string | null;
  customerName: string | null;
  currentStage: CreditOriginationStageCode;
  currentStageStatus: string;
  enteredOn: string | null;
  daysInStage: number | null;
  daysSinceLastAction?: number | null;
  responsibleParty?: string | null;
  responsibleStaffId: number | null;
  responsibleStaffName: string | null;
  officeId: number | null;
  productId: number | null;
}

export interface FineractPage<T> {
  totalFilteredRecords: number;
  pageItems: T[];
}

export interface CreditOriginationDashboard {
  businessDate: string | null;
  stalledThresholdDays: number;
  agingUnit: string;
  inactiveThresholdDays?: number | null;
  customerProfile?: CreditCustomerProfile | null;
  crmSync?: CreditOriginationSync | null;
  officeId: number | null;
  productId: number | null;
  summary: CreditOriginationDashboardSummary;
  stages: CreditOriginationStageDistribution[];
  stalledApplications: FineractPage<CreditOriginationStalledApplication>;
}

/**
 * The age that orders, filters and labels the stalled table: days without action on v1.3 servers
 * (red-only list), days in stage on older servers, which order by it.
 */
export function stalledApplicationAge(
  row: CreditOriginationStalledApplication,
  inactiveThresholdDays: number | null | undefined
): number | null {
  return inactiveThresholdDays === CREDIT_ORIGINATION_RED_STALLED_DAYS
    ? (row.daysSinceLastAction ?? null)
    : row.daysInStage;
}

const optionalId = (value: unknown): value is number | null | undefined =>
  value === null || value === undefined || isPositiveId(value);

function normalizeScoreDistribution(value: unknown): CreditScoreDistribution | null {
  if (!isRecord(value)) return null;
  const { preApproved, humanReview, rejected, notFinalized } = value;
  return isCount(preApproved) && isCount(humanReview) && isCount(rejected) && isCount(notFinalized)
    ? { preApproved, humanReview, rejected, notFinalized }
    : null;
}

function normalizeInactivityRule(value: unknown): CreditInactivityRule | null {
  if (!isRecord(value)) return null;
  const { thresholdDays, withinThreshold, measured } = value;
  return isPositiveId(thresholdDays) && isCount(withinThreshold) && isCount(measured) && withinThreshold <= measured
    ? { thresholdDays, withinThreshold, measured }
    : null;
}

function normalizeSummary(value: unknown): CreditOriginationDashboardSummary | null {
  if (
    !isRecord(value) ||
    !isCount(value.activeProspects) ||
    !isCount(value.activeApplications) ||
    !isCount(value.stalledProspects) ||
    !isCount(value.stalledApplications) ||
    !isCount(value.unknownAgingApplications) ||
    !isCount(value.parametricScoreProspects) ||
    !isCount(value.parametricScoreApplications) ||
    typeof value.progressRateAvailability !== 'string'
  ) {
    return null;
  }
  // Fineract can omit the null value when the formula is undefined.
  const progressRate =
    typeof value.progressRate === 'number' && Number.isFinite(value.progressRate) ? value.progressRate : null;
  if (value.progressRate != null && progressRate === null) return null;
  return {
    activeProspects: value.activeProspects,
    activeApplications: value.activeApplications,
    stalledProspects: value.stalledProspects,
    stalledApplications: value.stalledApplications,
    unknownAgingApplications: value.unknownAgingApplications,
    parametricScoreProspects: value.parametricScoreProspects,
    parametricScoreApplications: value.parametricScoreApplications,
    progressRate,
    progressRateAvailability: value.progressRateAvailability,
    stalledOrangeProspects: countOrNull(value.stalledOrangeProspects),
    stalledRedProspects: countOrNull(value.stalledRedProspects),
    scoreDistribution: normalizeScoreDistribution(value.scoreDistribution),
    slaCompliance:
      typeof value.slaCompliance === 'number' && Number.isFinite(value.slaCompliance) ? value.slaCompliance : null,
    slaComplianceAvailability: stringOrNull(value.slaComplianceAvailability),
    inactivityRule: normalizeInactivityRule(value.inactivityRule)
  };
}

function normalizeDistribution(value: unknown): CreditOriginationStageDistribution | null {
  if (
    !isRecord(value) ||
    !isStageCode(value.code) ||
    !isPositiveId(value.order) ||
    !isCount(value.prospectCount) ||
    !isCount(value.applicationCount) ||
    !isCount(value.stalledProspectCount) ||
    !isCount(value.stalledApplicationCount) ||
    !isCount(value.unknownAgingApplicationCount) ||
    (value.statusAvailability !== 'DERIVED' && value.statusAvailability !== 'EVENTS_ONLY')
  ) {
    return null;
  }
  return {
    code: value.code,
    displayName: stringOrNull(value.displayName) ?? value.code,
    order: value.order,
    prospectCount: value.prospectCount,
    applicationCount: value.applicationCount,
    stalledProspectCount: value.stalledProspectCount,
    stalledApplicationCount: value.stalledApplicationCount,
    stalledOrangeApplicationCount: countOrNull(value.stalledOrangeApplicationCount),
    stalledRedApplicationCount: countOrNull(value.stalledRedApplicationCount),
    unknownAgingApplicationCount: value.unknownAgingApplicationCount,
    statusAvailability: value.statusAvailability
  };
}

function normalizeStalled(item: unknown): CreditOriginationStalledApplication | null {
  if (!isRecord(item)) return null;
  const creditApplicationId = item.creditApplicationId ?? null;
  const clientId = item.clientId ?? null;
  const daysInStage = item.daysInStage ?? null;
  if (
    (!isPositiveId(creditApplicationId) && !(creditApplicationId === null && isApplicationId(item.applicationId))) ||
    (!isPositiveId(clientId) && !(creditApplicationId === null && clientId === null)) ||
    !optionalId(item.prospectId) ||
    !optionalId(item.responsibleStaffId) ||
    !isStageCode(item.currentStage) ||
    typeof item.currentStageStatus !== 'string' ||
    (!isCount(daysInStage) && !(daysInStage === null && isCount(item.daysSinceLastAction)))
  ) {
    return null;
  }
  return {
    prospectId: item.prospectId ?? null,
    creditApplicationId: isPositiveId(item.creditApplicationId) ? item.creditApplicationId : null,
    clientId: isPositiveId(item.clientId) ? item.clientId : null,
    applicationId: isApplicationId(item.applicationId) ? item.applicationId : null,
    customerName: stringOrNull(item.customerName),
    currentStage: item.currentStage,
    currentStageStatus: item.currentStageStatus,
    enteredOn: normalizeTimestamp(item.enteredOn),
    daysInStage: countOrNull(item.daysInStage),
    daysSinceLastAction: countOrNull(item.daysSinceLastAction),
    responsibleParty: stringOrNull(item.responsibleParty),
    responsibleStaffId: item.responsibleStaffId ?? null,
    responsibleStaffName: stringOrNull(item.responsibleStaffName),
    officeId: isPositiveId(item.officeId) ? item.officeId : null,
    productId: isPositiveId(item.productId) ? item.productId : null
  };
}

/**
 * Validates a dashboard response against the request that produced it. Returns null when any
 * critical structure is missing, so an unverifiable response is never shown as zero activity.
 */
export function normalizeCreditOriginationDashboard(
  value: unknown,
  query: CreditOriginationDashboardQuery
): CreditOriginationDashboard | null {
  if (!isRecord(value) || !Array.isArray(value.stages) || !isCount(value.stalledThresholdDays)) return null;
  const { stalledThresholdDays } = value;
  const inactiveThresholdDays = countOrNull(value.inactiveThresholdDays);
  const customerProfile = isCreditCustomerProfile(value.customerProfile) ? value.customerProfile : null;
  const summary = normalizeSummary(value.summary);
  const page = value.stalledApplications;
  const officeId = value.officeId ?? null;
  const productId = value.productId ?? null;
  if (
    !summary ||
    !isRecord(page) ||
    !isCount(page.totalFilteredRecords) ||
    !Array.isArray(page.pageItems) ||
    page.pageItems.length > query.limit ||
    !optionalId(officeId) ||
    !optionalId(productId) ||
    // The response must describe the filters that were requested.
    officeId !== (query.officeId ?? null) ||
    productId !== (query.productId ?? null) ||
    (value.customerProfile != null && customerProfile === null) ||
    customerProfile !== (query.customerProfile ?? null)
  ) {
    return null;
  }
  // A page before the end of the stalled set cannot be empty, including the first page.
  if (!page.pageItems.length && query.offset < page.totalFilteredRecords) return null;

  const stages = value.stages.map(normalizeDistribution);
  if (stages.some((stage) => stage === null)) return null;
  const ordered = (stages as CreditOriginationStageDistribution[]).sort((left, right) => left.order - right.order);
  if (
    ordered.length !== CREDIT_ORIGINATION_STAGE_CODES.length ||
    ordered.some((stage, index) => stage.code !== CREDIT_ORIGINATION_STAGE_CODES[index])
  ) {
    return null;
  }

  const items = page.pageItems.map(normalizeStalled);
  if (items.some((item) => item === null)) return null;
  const rows = items as CreditOriginationStalledApplication[];
  const redOnly = inactiveThresholdDays === CREDIT_ORIGINATION_RED_STALLED_DAYS;
  // Every row must be stalled and ordered oldest first by the age the table shows, so the red rows form a prefix.
  const days = rows.map((row) => stalledApplicationAge(row, inactiveThresholdDays) ?? -1);
  if (
    new Set(rows.map((row) => row.creditApplicationId ?? row.applicationId)).size !== rows.length ||
    days.some(
      (day, index) =>
        day <= (redOnly ? inactiveThresholdDays : stalledThresholdDays) || (index > 0 && day > days[index - 1])
    )
  ) {
    return null;
  }

  return {
    businessDate: normalizeLocalDate(value.businessDate),
    stalledThresholdDays,
    inactiveThresholdDays,
    customerProfile,
    crmSync: normalizeOriginationSync(value.crmSync),
    agingUnit: stringOrNull(value.agingUnit) ?? '',
    officeId,
    productId,
    summary,
    stages: ordered,
    stalledApplications: {
      totalFilteredRecords: page.totalFilteredRecords,
      pageItems: rows
    }
  };
}
